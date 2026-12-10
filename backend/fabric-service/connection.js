'use strict';

const { connect, signers } = require('@hyperledger/fabric-gateway');
const grpc = require('@grpc/grpc-js');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const channelName = process.env.FABRIC_CHANNEL || 'mychannel';
const chaincodeName = process.env.FABRIC_CHAINCODE || 'vendorchain';
const mspId = process.env.FABRIC_MSP_ID || 'Org1MSP';
const peerEndpoint = process.env.FABRIC_PEER_ENDPOINT || 'localhost:7051';
const peerHostAlias = process.env.FABRIC_PEER_HOST_ALIAS || 'peer0.org1.example.com';

// Path to the Fabric test network crypto materials (override on Windows/custom setups)
const testNetworkPath =
  process.env.FABRIC_TEST_NETWORK_DIR ||
  path.join(os.homedir(), 'fabric-samples', 'test-network');
const org1Path =
  process.env.FABRIC_ORG1_PATH ||
  path.join(
    testNetworkPath,
    'organizations',
    'peerOrganizations',
    'org1.example.com'
  );

// Single shared connection reused across all requests.
// Reset on connection errors so the next call reconnects cleanly.
let sharedConnection = null;

async function newGrpcConnection() {
  const tlsCertPath = path.join(
    org1Path,
    'peers',
    'peer0.org1.example.com',
    'tls',
    'ca.crt'
  );

  if (!fs.existsSync(tlsCertPath)) {
    throw new Error(
      `TLS cert not found at ${tlsCertPath}\n` +
      `Make sure the Fabric test network is running, or set FABRIC_TEST_NETWORK_DIR / FABRIC_ORG1_PATH in .env:\n` +
      `  cd ~/fabric-samples/test-network\n` +
      `  ./network.sh up createChannel -ca`
    );
  }

  const tlsCert = fs.readFileSync(tlsCertPath);
  const tlsCredentials = grpc.credentials.createSsl(tlsCert);

  return new grpc.Client(peerEndpoint, tlsCredentials, {
    'grpc.ssl_target_name_override': peerHostAlias
  });
}

async function newIdentity() {
  const signcertsPath = path.join(
    org1Path,
    'users',
    'User1@org1.example.com',
    'msp',
    'signcerts'
  );

  const cryptogenCert = path.join(
    signcertsPath,
    'User1@org1.example.com-cert.pem'
  );
  const caCert = path.join(signcertsPath, 'cert.pem');

  const certPath = fs.existsSync(cryptogenCert)
    ? cryptogenCert
    : fs.existsSync(caCert)
      ? caCert
      : null;

  if (!certPath) {
    throw new Error(
      `User cert not found in ${signcertsPath}\n` +
      `Expected either User1@org1.example.com-cert.pem (cryptogen) or cert.pem (CA mode)`
    );
  }

  const credentials = fs.readFileSync(certPath);
  return { mspId, credentials };
}

async function newSigner() {
  const keyStorePath = path.join(
    org1Path,
    'users',
    'User1@org1.example.com',
    'msp',
    'keystore'
  );

  if (!fs.existsSync(keyStorePath)) {
    throw new Error(`Keystore not found at ${keyStorePath}`);
  }

  const files = fs.readdirSync(keyStorePath);
  if (files.length === 0) {
    throw new Error('No private key found in keystore directory');
  }

  const keyPath = path.join(keyStorePath, files[0]);
  const privateKeyPem = fs.readFileSync(keyPath);
  const privateKey = crypto.createPrivateKey(privateKeyPem);

  return signers.newPrivateKeySigner(privateKey);
}

async function connectToFabric() {
  const client = await newGrpcConnection();

  const gateway = connect({
    client,
    identity: await newIdentity(),
    signer: await newSigner(),
    evaluateOptions: () => ({ deadline: Date.now() + 5000 }),
    endorseOptions: () => ({ deadline: Date.now() + 15000 }),
    submitOptions: () => ({ deadline: Date.now() + 5000 }),
    commitStatusOptions: () => ({ deadline: Date.now() + 60000 }),
  });

  return { gateway, client };
}

// Returns the shared connection, creating it on first use
async function getConnection() {
  if (!sharedConnection) {
    sharedConnection = await connectToFabric();
  }
  return sharedConnection;
}

// Closes the shared connection so the next call reconnects
function resetConnection() {
  if (sharedConnection) {
    try { sharedConnection.gateway.close(); } catch (e) { /* ignore */ }
    try { sharedConnection.client.close(); } catch (e) { /* ignore */ }
    sharedConnection = null;
  }
}

function isConnectionError(error) {
  return /UNAVAILABLE|UNREACHABLE|ECONNRESET|ECONNREFUSED|deadline/i.test(
    error.message || ''
  );
}

// Runs a transaction against the chaincode using the shared connection
async function withFabric(fn) {
  const conn = await getConnection();
  try {
    const network = conn.gateway.getNetwork(channelName);
    const contract = network.getContract(chaincodeName);
    return await fn(contract);
  } catch (error) {
    if (isConnectionError(error)) {
      console.warn('Fabric connection error — will reconnect on next call:', error.message);
      resetConnection();
    }
    throw error;
  }
}

module.exports = { connectToFabric, getConnection, withFabric, channelName, chaincodeName };
