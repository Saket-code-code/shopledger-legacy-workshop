'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const invoice = require('../lib/invoice');
const pricing = require('../lib/pricing');
const reports = require('../lib/reports');

function orderFromPricing(items, coupon) {
  const totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 1001,
    date: '28/11/2026',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('pricing applies the HSN GST slab to taxable amount and splits GST equally', () => {
  const items = [{ id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 }];
  const totals = pricing.computeTotals(items, '');

  assert.deepEqual(
    { subtotal: totals.subtotal, discount: totals.discount, taxable: totals.taxable, tax: totals.tax, cgst: totals.cgst, sgst: totals.sgst, total: totals.total },
    { subtotal: 200, discount: 0, taxable: 200, tax: 10, cgst: 5, sgst: 5, total: 210 }
  );
  assert.equal(totals.lines[0].gstPercent, 5);
  assert.equal(totals.lines[0].tax, 10);
});

test('invoice GST and total match the figures recorded for an HSN-priced order', () => {
  const order = orderFromPricing([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 }
  ]);
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.tax, 10);
  assert.equal(order.total, 210);
  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.rows[0].lineTax, 10);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
});

test('invoice preserves the recorded capped coupon discount, GST, and total', () => {
  const order = orderFromPricing([
    { id: 8, name: 'Tea', sku: 'TEA-1', hsn: '0902', price: 2000, qty: 1 }
  ], 'SAVE10');
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.discount, 150);
  assert.equal(order.tax, 333);
  assert.equal(order.total, 2183);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.rows[0].lineTax, 333);
  assert.equal(figures.tax, order.tax);
  assert.equal(figures.total, order.total);
});

test('invoice preserves recorded totals when the applied coupon is now expired', () => {
  const order = {
    subtotal: 1000,
    discount: 200,
    tax: 144,
    total: 944,
    items: [{ id: 8, name: 'Tea', sku: 'TEA-1', hsn: '0902', price: 1000, qty: 1 }],
    coupon: 'DIWALI20'
  };
  const figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.discount, 200);
  assert.equal(figures.rows[0].lineTax, 144);
  assert.equal(figures.tax, 144);
  assert.equal(figures.total, 944);
});

test('GST reconciliation matches an invoice to the order ledger figures', () => {
  const order = orderFromPricing([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 }
  ]);
  const result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].ledgerTax, 10);
  assert.equal(result.rows[0].invoiceTax, 10);
  assert.equal(result.rows[0].ledgerTotal, 210);
  assert.equal(result.rows[0].invoiceTotal, 210);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
});

test('invoice rendering does not show a reconciliation warning when figures match the order', () => {
  const order = orderFromPricing([
    { id: 1, name: 'Rice', sku: 'RICE-1', hsn: '1006', price: 100, qty: 2 }
  ]);
  const html = invoice.render(order);

  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});
