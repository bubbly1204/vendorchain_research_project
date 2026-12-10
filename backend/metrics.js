'use strict';

const client = require('prom-client');

// This creates a default registry that prom-client uses to store all metrics
const register = new client.Registry();

// Collect default Node.js metrics automatically
// (memory usage, CPU, event loop lag, etc.)
client.collectDefaultMetrics({ register });

// ── VENDOR METRICS ────────────────────────────────────────────

// Total number of vendor registrations since server started
const vendorRegistrationsTotal = new client.Counter({
  name: 'vendorchain_vendor_registrations_total',
  help: 'Total number of vendor registrations',
  registers: [register],
});

// ── SUBMISSION METRICS ────────────────────────────────────────

// Total submissions — broken down by result (PASS or FAIL)
const submissionsTotal = new client.Counter({
  name: 'vendorchain_submissions_total',
  help: 'Total number of compliance submissions',
  labelNames: ['result'],   // result = PASS or FAIL
  registers: [register],
});

// Pre-initialize label series so Grafana displays 0 instead of "No data"
submissionsTotal.inc({ result: 'PASS' }, 0);
submissionsTotal.inc({ result: 'FAIL' }, 0);

// ── COMPLIANCE METRICS ────────────────────────────────────────

// Pass rate as a gauge (a number that goes up and down, not just up)
// We update this every time a result is recorded
const compliancePassRate = new client.Gauge({
  name: 'vendorchain_compliance_pass_rate',
  help: 'Current compliance pass rate as a percentage (0-100)',
  registers: [register],
});

// ── PURCHASE METRICS ──────────────────────────────────────────

// Total purchases recorded
const purchasesTotal = new client.Counter({
  name: 'vendorchain_purchases_total',
  help: 'Total number of customer purchases',
  registers: [register],
});

// ── BLOCKCHAIN METRICS ────────────────────────────────────────

// How many times the blockchain was called successfully
const blockchainCallsTotal = new client.Counter({
  name: 'vendorchain_blockchain_calls_total',
  help: 'Total number of successful blockchain calls',
  labelNames: ['operation'],  // operation = register, compliance, purchase, query
  registers: [register],
});

// How many times the blockchain call failed
const blockchainErrorsTotal = new client.Counter({
  name: 'vendorchain_blockchain_errors_total',
  help: 'Total number of failed blockchain calls',
  registers: [register],
});

// ── API METRICS ───────────────────────────────────────────────

// How long API requests take (histogram buckets in seconds)
const httpRequestDurationSeconds = new client.Histogram({
  name: 'vendorchain_http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register],
});

module.exports = {
  register,
  vendorRegistrationsTotal,
  submissionsTotal,
  compliancePassRate,
  purchasesTotal,
  blockchainCallsTotal,
  blockchainErrorsTotal,
  httpRequestDurationSeconds,
};
