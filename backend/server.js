'use strict';

require('dotenv').config({ path: '../.env' });
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');

const {
  register,
  vendorRegistrationsTotal,
  submissionsTotal,
  compliancePassRate,
  purchasesTotal,
  blockchainCallsTotal,
  blockchainErrorsTotal,
  httpRequestDurationSeconds,
} = require('./metrics');

const {
  registerVendorOnChain,
  certifyVendorOnChain,
  queryVendorFromChain,
  recordComplianceOnChain,
  recordPurchaseOnChain,
  queryPurchaseFromChain,
  getAuditHistoryFromChain,
} = require('./fabric-service/blockchain-service');

const app = express();
const PORT = process.env.PORT || 3001;

// Supabase admin client (bypasses RLS for backend operations)
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

app.use(cors());
app.use(express.json());

// Middleware: time every incoming HTTP request
app.use((req, res, next) => {
  const end = httpRequestDurationSeconds.startTimer();
  res.on('finish', () => {
    end({
      method: req.method,
      route: req.route ? req.route.path : req.path,
      status_code: res.statusCode,
    });
  });
  next();
});

// ── METRICS ENDPOINT ──────────────────────────────────────────
// Prometheus scrapes this URL every 15 seconds

app.get('/metrics', async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (error) {
    res.status(500).end(error.message);
  }
});

// ── HEALTH CHECK ─────────────────────────────────────────────

app.get('/health', (req, res) => {
  res.json({
    status: 'running',
    service: 'VendorChain Backend API',
    timestamp: new Date().toISOString()
  });
});

// ── VENDOR ROUTES ─────────────────────────────────────────────

// Register vendor on blockchain and update Supabase
app.post('/api/vendor/register', async (req, res) => {
  try {
    const { vendorId, name, company, certified, profileId } = req.body;

    if (!vendorId || !name || !company) {
      return res.status(400).json({
        error: 'vendorId, name, and company are required'
      });
    }

    // Write to blockchain first. Vendors start uncertified — the admin must
    // explicitly approve the certificate via POST /api/admin/approve.
    const blockchainResult = await registerVendorOnChain(
      vendorId, name, company, certified ?? false
    );

    // Increment metrics
    vendorRegistrationsTotal.inc();
    blockchainCallsTotal.inc({ operation: 'register' });  

    res.json({
      success: true,
      blockchain: blockchainResult,
      message: 'Vendor registered on blockchain successfully'
    });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('POST /api/vendor/register error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Resolve a Fabric tx ID hash to its vendor UUID via Supabase (blockchain_tx_id),
// then return the ledger record for the resolved UUID.
// Searching the ledger by raw txid fails — QueryVendor keys vendors by UUID.
app.get('/api/vendor/tx/:txId', async (req, res) => {
  try {
    const txId = req.params.txId;

    // The approve flow writes the same hash to the vendors row and the product row
    let vendorId = null;
    const { data: vendorRow } = await supabase
      .from('vendors')
      .select('id')
      .eq('blockchain_tx_id', txId)
      .maybeSingle();

    if (vendorRow?.id) {
      vendorId = vendorRow.id;
    } else {
      const { data: productRow } = await supabase
        .from('products')
        .select('vendor_id')
        .eq('blockchain_tx_id', txId)
        .maybeSingle();
      if (productRow?.vendor_id) vendorId = productRow.vendor_id;
    }

    if (!vendorId) {
      return res.status(404).json({
        success: false,
        error: `No vendor or product record found for tx ${txId}`
      });
    }

    const vendor = await queryVendorFromChain(vendorId);
    blockchainCallsTotal.inc({ operation: 'query' });
    console.log(`✓ Resolved tx ${txId} -> vendor ${vendorId}`);
    res.json({ success: true, vendorId, vendor });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('GET /api/vendor/tx/:txId error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Query vendor from blockchain. Only vendor UUIDs are valid ledger keys —
// a Fabric tx hash here would produce a cryptic "vendor does not exist" error.
app.get('/api/vendor/:vendorId', async (req, res) => {
  try {
    const vendorId = req.params.vendorId;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(vendorId);

    if (!isUuid) {
      return res.status(400).json({
        success: false,
        error: `'${vendorId}' is not a vendor UUID. If you have a transaction hash, use /api/vendor/tx/:txId instead.`
      });
    }

    const vendor = await queryVendorFromChain(vendorId);
    blockchainCallsTotal.inc({ operation: 'query' });
    res.json({ success: true, vendor });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('GET /api/vendor/:id error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ── COMPLIANCE ROUTES ─────────────────────────────────────────

// Record OPA compliance result on blockchain + update Supabase
app.post('/api/compliance/record', async (req, res) => {
  try {
    const { vendorId, sbomHash, opaResult, riskLevel, submissionId } = req.body;

    if (!vendorId || !sbomHash || !opaResult) {
      return res.status(400).json({
        error: 'vendorId, sbomHash, and opaResult are required'
      });
    }

    // Write to blockchain
    const blockchainResult = await recordComplianceOnChain(
      vendorId, sbomHash, opaResult, riskLevel
    );

    // Increment metrics
    submissionsTotal.inc({ result: opaResult });
    blockchainCallsTotal.inc({ operation: 'compliance' });

    // Recalculate pass rate using prom-client's public get() API
    const subMetric = await submissionsTotal.get();
    const passCount = subMetric.values.find((v) => v.labels.result === 'PASS')?.value || 0;
    const failCount = subMetric.values.find((v) => v.labels.result === 'FAIL')?.value || 0;
    const total = passCount + failCount;
    if (total > 0) {
      compliancePassRate.set(Math.round((passCount / total) * 100));
    }

    // Update submission in Supabase with blockchain record ID.
    // NOTE: the product is deliberately NOT auto-marked 'compliant' here —
    // uploads stay 'pending' until the admin reviews them via /api/admin/approve.
    if (submissionId) {
      const { error } = await supabase
        .from('submissions')
        .update({
          blockchain_tx_id: blockchainResult.recordId,
          opa_result: opaResult,
          risk_level: riskLevel
        })
        .eq('id', submissionId);

      if (error) console.error('Supabase submission update error:', error.message);
    }

    res.json({
      success: true,
      blockchain: blockchainResult,
      message: `Compliance result ${opaResult} recorded permanently on blockchain`
    });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('POST /api/compliance/record error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ── PURCHASE ROUTES ───────────────────────────────────────────

// Record a customer purchase on blockchain + update Supabase
app.post('/api/purchase/record', async (req, res) => {
  try {
    const { customerId, productId, vendorId, amount, supabasePurchaseId } = req.body;

    if (!customerId || !productId || !vendorId || !amount) {
      return res.status(400).json({
        error: 'customerId, productId, vendorId, and amount are required'
      });
    }

    // Write to blockchain
    const blockchainResult = await recordPurchaseOnChain(
      customerId, productId, vendorId, amount
    );

    // Increment metrics
    purchasesTotal.inc();
    blockchainCallsTotal.inc({ operation: 'purchase' });

    // Update purchase in Supabase with blockchain purchase ID
    if (supabasePurchaseId) {
      const { error } = await supabase
        .from('purchases')
        .update({ blockchain_tx_id: blockchainResult.purchaseId })
        .eq('id', supabasePurchaseId);

      if (error) console.error('Supabase purchase update error:', error.message);
    }

    res.json({
      success: true,
      blockchain: blockchainResult,
      message: 'Purchase permanently recorded on blockchain'
    });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('POST /api/purchase/record error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// Query purchase from blockchain
app.get('/api/purchase/:purchaseId', async (req, res) => {
  try {
    const purchase = await queryPurchaseFromChain(req.params.purchaseId);
    blockchainCallsTotal.inc({ operation: 'query' });
    res.json({ success: true, purchase });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('GET /api/purchase/:id error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ── AUDIT ROUTES ──────────────────────────────────────────────

// Get full audit trail for any key from the blockchain
app.get('/api/audit/:key', async (req, res) => {
  try {
    const history = await getAuditHistoryFromChain(req.params.key);
    blockchainCallsTotal.inc({ operation: 'query' });
    res.json({ success: true, history });
  } catch (error) {
    blockchainErrorsTotal.inc();
    console.error('GET /api/audit/:key error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// ── ADMIN ROUTES ─────────────────────────────────────────────

// All pending vendor product submissions across ALL vendors.
// Uses the service-role Supabase client, so it bypasses Row Level Security on purpose.
// ?status=pending | approved | rejected | compliant | non_compliant | all
app.get('/api/admin/submissions', async (req, res) => {
  try {
    const status = (req.query.status || 'all').toString().toLowerCase();

    const productSelect = status !== 'all'
      ? 'products!inner(name, version, status)'
      : 'products(name, version, status)';

    let query = supabase
      .from('submissions')
      .select(`*, ${productSelect}, vendors(company_name, certificate_status, profiles(full_name))`)
      .order('created_at', { ascending: false });

    if (status !== 'all') {
      query = query.eq('products.status', status);
    }

    const { data, error } = await query;
    if (error) throw new Error(`Supabase query failed: ${error.message}`);

    console.log(`✓ Admin: GET ${data?.length ?? 0} submission(s) [status=${status}]`);
    res.json({ success: true, submissions: data || [] });
  } catch (error) {
    console.error('GET /api/admin/submissions error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// High-level counts for the admin dashboard
app.get('/api/admin/stats', async (req, res) => {
  try {
    const [
      vendors, pendingVendors,
      submissions, passedSubs,
      products, pendingProducts, verifiedProducts,
      purchases
    ] = await Promise.all([
      supabase.from('vendors').select('*', { count: 'exact', head: true }),
      supabase.from('vendors').select('*', { count: 'exact', head: true }).eq('certificate_status', 'pending'),
      supabase.from('submissions').select('*', { count: 'exact', head: true }),
      supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('opa_result', 'PASS'),
      supabase.from('products').select('*', { count: 'exact', head: true }),
      supabase.from('products').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('products').select('*', { count: 'exact', head: true }).in('status', ['approved', 'compliant']),
      supabase.from('purchases').select('*', { count: 'exact', head: true }),
    ]);

    const total = submissions.count || 0;
    const passed = passedSubs.count || 0;

    res.json({
      success: true,
      stats: {
        totalVendors: vendors.count || 0,
        pendingVendors: pendingVendors.count || 0,
        totalSubmissions: total,
        pendingSubmissions: pendingProducts.count || 0,
        passRate: total > 0 ? Math.round((passed / total) * 100) : 0,
        totalProducts: products.count || 0,
        verifiedProducts: verifiedProducts.count || 0,
        totalPurchases: purchases.count || 0,
      }
    });
  } catch (error) {
    console.error('GET /api/admin/stats error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Admin approve/reject:
//  1) Update product status (approved -> visible to customers / rejected -> blocked)
//  2) Update vendor certificate status
//  3) Commit certification change to Hyperledger Fabric (new tx ID per call)
//  If step 3 fails, both Supabase rows are ROLLED BACK to 'pending' (tx -> NULL).
app.post('/api/admin/approve', async (req, res) => {
  try {
    const { submissionId, productId, vendorId, action } = req.body;

    if (!vendorId || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({
        success: false,
        error: 'vendorId and action ("approve" | "reject") are required'
      });
    }

    const certified = action === 'approve';
    const productStatus = certified ? 'approved' : 'rejected';
    const vendorStatus = certified ? 'approved' : 'rejected';

    // 1. Product status in Supabase
    if (productId) {
      const { error } = await supabase
        .from('products')
        .update({ status: productStatus })
        .eq('id', productId);
      if (error) {
        console.error('Supabase product update error:', error.message);
        return res.status(500).json({ success: false, error: error.message });
      }
    }

    // 2. Vendor certificate status in Supabase
    const { error: vendorError } = await supabase
      .from('vendors')
      .update({ certificate_status: vendorStatus })
      .eq('id', vendorId);
    if (vendorError) {
      console.error('Supabase vendor update error:', vendorError.message);
      return res.status(500).json({ success: false, error: vendorError.message });
    }

    // 3. CertifyVendor on the ledger — new transaction every call.
    // If signup skipped RegisterVendor (backend was down), register first as fallback.
    let blockchainResult = null;
    try {
      try {
        blockchainResult = await certifyVendorOnChain(vendorId, certified);
      } catch (firstErr) {
        if (!/does not exist/i.test(firstErr.message || '')) {
          throw firstErr;
        }
        const { data: vendorRow, error: lookupErr } = await supabase
          .from('vendors')
          .select('company_name, profiles(full_name)')
          .eq('id', vendorId)
          .single();
        if (lookupErr || !vendorRow) {
          throw firstErr;
        }
        const vendorName = vendorRow.profiles?.full_name || vendorRow.company_name;
        await registerVendorOnChain(vendorId, vendorName, vendorRow.company_name, false);
        vendorRegistrationsTotal.inc();
        blockchainCallsTotal.inc({ operation: 'register' });
        blockchainResult = await certifyVendorOnChain(vendorId, certified);
      }
      blockchainCallsTotal.inc({ operation: 'certify' });
    } catch (chainError) {
      blockchainErrorsTotal.inc();
      // ── ROLLBACK: Fabric failed AFTER Supabase was updated ──
      // Revert both rows to 'pending' so no zombie state is left behind.
      console.error('Blockchain certification failed — rolling back Supabase:', chainError.message);

      const rollbackErrors = [];
      if (productId) {
        const { error: rb } = await supabase
          .from('products')
          .update({ status: 'pending', blockchain_tx_id: null })
          .eq('id', productId);
        if (rb) rollbackErrors.push(`product rollback: ${rb.message}`);
      }
      const { error: vb } = await supabase
        .from('vendors')
        .update({ certificate_status: 'pending', blockchain_tx_id: null })
        .eq('id', vendorId);
      if (vb) rollbackErrors.push(`vendor rollback: ${vb.message}`);
      if (rollbackErrors.length) console.error('Rollback incomplete:', rollbackErrors.join('; '));

      console.log(`↩︎ Rolled back product=${productId ?? '-'} and vendor=${vendorId} to 'pending'`);
      return res.status(500).json({
        success: false,
        rolledBack: rollbackErrors.length === 0,
        error: `Blockchain certification failed and Supabase was reset to 'pending': ${chainError.message}`,
        action,
        vendorId
      });
    }

    // 4. Persist the new blockchain tx ID on the product for audit lookups
    if (productId && blockchainResult?.txId) {
      const { error: txError } = await supabase
        .from('products')
        .update({ blockchain_tx_id: blockchainResult.txId })
        .eq('id', productId);
      if (txError) console.error('Supabase tx backfill error:', txError.message);
    }

    // 4a. Persist the Fabric transaction ID hash on the vendors row
    // Error is logged only — the ledger commit already succeeded, so the
    // success response must not be disrupted by a DB hygiene failure.
    if (blockchainResult?.txId) {
      const { error: vendorTxError } = await supabase
        .from('vendors')
        .update({
          certificate_status: action === 'approve' ? 'approved' : 'rejected',
          blockchain_tx_id: blockchainResult.txId
        })
        .eq('id', vendorId);
      if (vendorTxError) console.error('Supabase vendor tx backfill error:', vendorTxError.message);
    }

    console.log(`✓ Admin ${action} vendor=${vendorId} — committed tx ${blockchainResult.txId}`);
    res.json({
      success: true,
      message: `Vendor ${certified ? 'approved and certified' : 'rejected and decertified'} on the blockchain`,
      action,
      transactionId: blockchainResult.txId,
      blockchain: blockchainResult
    });
  } catch (error) {
    console.error('POST /api/admin/approve error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── CUSTOMER ROUTES ───────────────────────────────────────────
// Uses service-role Supabase client so RLS on products/vendors never hides
// admin-approved products or vendor company names from customers.

app.get('/api/customer/products', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('products')
      .select('*, vendors(company_name)')
      .in('status', ['approved', 'compliant'])
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Supabase query failed: ${error.message}`);
    res.json({ success: true, products: data || [] });
  } catch (error) {
    console.error('GET /api/customer/products error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/customer/purchases/:customerId', async (req, res) => {
  try {
    const { customerId } = req.params;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(customerId);
    if (!isUuid) {
      return res.status(400).json({ success: false, error: 'Valid customerId UUID is required' });
    }

    const { data, error } = await supabase
      .from('purchases')
      .select('*, products(name, version, vendor_id, vendors(company_name))')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Supabase query failed: ${error.message}`);
    res.json({ success: true, purchases: data || [] });
  } catch (error) {
    console.error('GET /api/customer/purchases/:customerId error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.post('/api/customer/purchase', async (req, res) => {
  try {
    const { customerId, productId } = req.body;
    if (!customerId || !productId) {
      return res.status(400).json({ success: false, error: 'customerId and productId are required' });
    }

    const { data: product, error: productError } = await supabase
      .from('products')
      .select('id, name, vendor_id, price, status')
      .eq('id', productId)
      .single();

    if (productError || !product) {
      return res.status(404).json({ success: false, error: 'Product not found' });
    }

    if (!['approved', 'compliant'].includes(product.status)) {
      return res.status(400).json({ success: false, error: 'Product is not approved for purchase' });
    }

    const { data: purchase, error: purchaseError } = await supabase
      .from('purchases')
      .insert({
        customer_id: customerId,
        product_id: product.id,
        amount: product.price,
      })
      .select()
      .single();

    if (purchaseError || !purchase) {
      throw new Error(purchaseError?.message || 'Failed to record purchase in database');
    }

    let chainRecorded = false;
    let blockchainResult = null;
    try {
      blockchainResult = await recordPurchaseOnChain(
        customerId,
        product.id,
        product.vendor_id,
        product.price
      );
      purchasesTotal.inc();
      blockchainCallsTotal.inc({ operation: 'purchase' });
      chainRecorded = true;

      const { error: updateErr } = await supabase
        .from('purchases')
        .update({ blockchain_tx_id: blockchainResult.purchaseId })
        .eq('id', purchase.id);
      if (updateErr) console.error('Supabase purchase tx update error:', updateErr.message);
      purchase.blockchain_tx_id = blockchainResult.purchaseId;
    } catch (chainErr) {
      blockchainErrorsTotal.inc();
      console.warn('Blockchain purchase recording failed — saved to DB only:', chainErr.message);
    }

    res.json({
      success: true,
      chainRecorded,
      purchase,
      blockchain: blockchainResult,
      message: chainRecorded
        ? `Successfully purchased ${product.name}! Blockchain receipt recorded.`
        : `Purchased ${product.name} (saved to DB; blockchain unavailable).`,
    });
  } catch (error) {
    console.error('POST /api/customer/purchase error:', error.message);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ── START SERVER ──────────────────────────────────────────────

async function syncMetricsFromSupabase() {
  try {
    const [vendorsRes, passRes, failRes, purchasesRes] = await Promise.all([
      supabase.from('vendors').select('*', { count: 'exact', head: true }),
      supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('opa_result', 'PASS'),
      supabase.from('submissions').select('*', { count: 'exact', head: true }).eq('opa_result', 'FAIL'),
      supabase.from('purchases').select('*', { count: 'exact', head: true }),
    ]);

    const vendorCount = vendorsRes.count || 0;
    const passCount = passRes.count || 0;
    const failCount = failRes.count || 0;
    const purchaseCount = purchasesRes.count || 0;
    const totalSubs = passCount + failCount;

    if (vendorCount > 0) vendorRegistrationsTotal.inc(vendorCount);
    if (passCount > 0) submissionsTotal.inc({ result: 'PASS' }, passCount);
    if (failCount > 0) submissionsTotal.inc({ result: 'FAIL' }, failCount);
    if (purchaseCount > 0) purchasesTotal.inc(purchaseCount);
    compliancePassRate.set(totalSubs > 0 ? Math.round((passCount / totalSubs) * 100) : 0);

    console.log(
      `✓ Synced Prometheus metrics from Supabase (vendors=${vendorCount}, pass=${passCount}, fail=${failCount}, purchases=${purchaseCount})`
    );
  } catch (err) {
    console.warn('Could not seed initial metrics from Supabase:', err.message);
  }
}

app.listen(PORT, () => {
  console.log('\n================================================');
  console.log(`   VendorChain Backend API`);
  console.log('================================================');
  console.log(`   Running on  : http://localhost:${PORT}`);
  console.log(`   Health      : http://localhost:${PORT}/health`);
  console.log(`   Vendor API  : http://localhost:${PORT}/api/vendor`);
  console.log(`   Compliance  : http://localhost:${PORT}/api/compliance`);
  console.log(`   Purchase    : http://localhost:${PORT}/api/purchase`);
  console.log(`   Audit       : http://localhost:${PORT}/api/audit`);
  console.log('================================================\n');
  syncMetricsFromSupabase();
});

module.exports = app;
