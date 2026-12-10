'use strict';

const { withFabric } = require('./connection');
const { TextDecoder } = require('util');
const crypto = require('crypto');

const utf8Decoder = new TextDecoder();

// Generates a unique ID like "compliance_1722076800000_a3f2bc91"
function generateId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

// Chaincode stores aiRiskScore as an integer; map string levels to scores
function normalizeRiskLevel(riskLevel) {
  const levels = { low: 1, medium: 2, high: 3, critical: 4 };
  const n = Number(riskLevel);
  if (!Number.isNaN(n)) return String(n);
  return String(levels[String(riskLevel).toLowerCase()] ?? 0);
}

// Converts Go protobuf timestamps like "seconds:123 nanos:456000000" to ISO 8601
function formatTimestamp(timestamp) {
  if (!timestamp) return timestamp;
  const seconds = Number(timestamp.match(/seconds:(\d+)/)?.[1] ?? NaN);
  const nanos = Number(timestamp.match(/nanos:(\d+)/)?.[1] ?? 0);
  if (Number.isNaN(seconds)) return timestamp;
  return new Date(seconds * 1000 + nanos / 1e6).toISOString();
}

// ── VENDOR FUNCTIONS ────────────────────────────────────────

async function registerVendorOnChain(vendorId, name, company, certified) {
  try {
    await withFabric((contract) =>
      contract.submitTransaction(
        'RegisterVendor',
        vendorId,
        name,
        company,
        certified ? 'true' : 'false'
      )
    );

    console.log(`✓ Vendor ${vendorId} registered on blockchain`);
    return {
      success: true,
      vendorId,
      message: `Vendor ${name} from ${company} registered permanently on blockchain`
    };
  } catch (error) {
    throw new Error(`Blockchain RegisterVendor failed: ${error.message}`);
  }
}

async function queryVendorFromChain(vendorId) {
  try {
    const result = await withFabric((contract) =>
      contract.evaluateTransaction('QueryVendor', vendorId)
    );
    const vendor = JSON.parse(utf8Decoder.decode(result));

    console.log(`✓ Vendor ${vendorId} queried from blockchain`);
    return vendor;
  } catch (error) {
    throw new Error(`Blockchain QueryVendor failed: ${error.message}`);
  }
}

// ── CERTIFICATION FUNCTIONS ───────────────────────────────────

async function certifyVendorOnChain(vendorId, certified) {
  try {
    const result = await withFabric(async (contract) => {
      // fabric-gateway SDK: submitAsync returns the submitted transaction
      // object, from which we can extract the transaction ID hash
      const submitted = await contract.submitAsync('CertifyVendor', {
        arguments: [vendorId, certified ? 'true' : 'false']
      });

      // Await the ledger commit so failures surface for the rollback path
      const status = await submitted.getStatus();
      if (!status.successful) {
        throw new Error(`CertifyVendor commit failed: code=${status.code} tx=${status.transactionId}`);
      }

      const payloadBytes = await submitted.getResult();
      const txId = submitted.getTransactionId();
      return {
        txId,
        payload: payloadBytes ? utf8Decoder.decode(payloadBytes) : ''
      };
    });

    console.log(`✓ Vendor ${vendorId} certified=${certified} — tx ${result.txId}`);
    return {
      success: true,
      vendorId,
      certified,
      txId: result.txId,
      updated: JSON.parse(result.payload)
    };
  } catch (error) {
    throw new Error(`Blockchain CertifyVendor failed: ${error.message}`);
  }
}

// ── COMPLIANCE FUNCTIONS ─────────────────────────────────────

async function recordComplianceOnChain(vendorId, sbomHash, opaResult, riskLevel) {
  try {
    const recordId = generateId('compliance');

    // aiRiskScore is 0 unless a real risk level is provided
    await withFabric((contract) =>
      contract.submitTransaction(
        'RecordCompliance',
        recordId,
        vendorId,
        sbomHash,
        opaResult,
        normalizeRiskLevel(riskLevel)
      )
    );

    console.log(`✓ Compliance result ${opaResult} for ${vendorId} recorded on blockchain`);
    return {
      success: true,
      recordId,
      vendorId,
      opaResult,
      sbomHash,
      riskLevel: riskLevel ?? '0',
      message: `Compliance result ${opaResult} permanently recorded on blockchain`
    };
  } catch (error) {
    throw new Error(`Blockchain RecordCompliance failed: ${error.message}`);
  }
}

// ── PURCHASE FUNCTIONS ───────────────────────────────────────

async function recordPurchaseOnChain(customerId, productId, vendorId, amount) {
  try {
    const purchaseId = generateId('purchase');

    await withFabric((contract) =>
      contract.submitTransaction(
        'RecordPurchase',
        purchaseId,
        customerId,
        productId,
        vendorId,
        String(amount)
      )
    );

    console.log(`✓ Purchase ${purchaseId} recorded on blockchain`);
    return {
      success: true,
      purchaseId,
      customerId,
      productId,
      vendorId,
      amount,
      message: 'Purchase permanently recorded on blockchain'
    };
  } catch (error) {
    throw new Error(`Blockchain RecordPurchase failed: ${error.message}`);
  }
}

async function queryPurchaseFromChain(purchaseId) {
  try {
    const result = await withFabric((contract) =>
      contract.evaluateTransaction('QueryPurchase', purchaseId)
    );
    const purchase = JSON.parse(utf8Decoder.decode(result));

    console.log(`✓ Purchase ${purchaseId} queried from blockchain`);
    return purchase;
  } catch (error) {
    throw new Error(`Blockchain QueryPurchase failed: ${error.message}`);
  }
}

// ── AUDIT FUNCTIONS ──────────────────────────────────────────

async function getAuditHistoryFromChain(key) {
  try {
    const result = await withFabric((contract) =>
      contract.evaluateTransaction('GetAuditHistory', key)
    );

    // Chaincode returns "null" for keys with no history — treat as empty array
    let history = JSON.parse(utf8Decoder.decode(result));
    if (!Array.isArray(history)) history = [];

    // Chaincode timestamps arrive as "seconds:123 nanos:456" — convert to ISO
    history = history.map((entry) => ({
      ...entry,
      timestamp: formatTimestamp(entry.timestamp)
    }));

    console.log(`✓ Audit history for ${key} retrieved — ${history.length} entries`);
    return history;
  } catch (error) {
    throw new Error(`Blockchain GetAuditHistory failed: ${error.message}`);
  }
}

module.exports = {
  registerVendorOnChain,
  certifyVendorOnChain,
  queryVendorFromChain,
  recordComplianceOnChain,
  recordPurchaseOnChain,
  queryPurchaseFromChain,
  getAuditHistoryFromChain
};
