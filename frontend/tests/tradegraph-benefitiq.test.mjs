import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("TradeGraph page calls getExporterTradeGraph and populates liveGraph/liveCompare", () => {
  const src = read("src/app/tradegraph/page.tsx");
  assert.match(src, /api\.getExporterTradeGraph\(/);
  assert.match(src, /setLiveGraph\(exporterGraphResp\)/);
  assert.match(src, /setLiveCompare\(comparisonResponse\)/);
  assert.match(src, /SUPPORTED_MARKETS/);
  assert.match(src, /AU/);
  assert.match(src, /GB/);
  assert.doesNotMatch(src, /2026-12-18/);
  assert.doesNotMatch(src, /2027-01-05/);
});

test("TradeGraph components render verification badges, conflicts, and destination citations", () => {
  const citationCard = read("src/components/tradegraph/rule-citation-card.tsx");
  assert.match(citationCard, /conflictingPairs/);
  assert.match(citationCard, /excludedRules/);
  assert.match(citationCard, /supersededRules/);
  assert.match(citationCard, /rule\.verification_status/);
  assert.doesNotMatch(citationCard, />\s*Verified Rules\s*</);

  const routeTable = read("src/components/tradegraph/market-route-table.tsx");
  assert.match(routeTable, /rules_of_origin/);
  assert.match(routeTable, /destination_citations/);
});

test("BenefitIQ page uses evaluateBenefits baseline, removes silent mock fallback, and shows loading/error/OFFLINE_ESTIMATE", () => {
  const src = read("src/app/benefitiq/page.tsx");
  assert.match(src, /api\s*\.evaluateBenefits\(activeShipment\.shipment_id\)/);
  assert.doesNotMatch(src, /mockRunBenefitIQ/);
  assert.match(src, /OFFLINE_ESTIMATE/);
  assert.match(src, /role="status"/);
  assert.match(src, /role="alert"/);
  assert.match(src, /hsNotConfirmed/);
  assert.match(
    src,
    /res\.calculation_verification_status === "verified" \? res\.total_benefit_inr : null/
  );
});

test("BenefitIQ components support arbitrary HS8/ISO-2 and display verification status badges", () => {
  const controls = read("src/components/benefitiq/what-if-controls.tsx");
  assert.match(controls, /id="wi-hs"/);
  assert.match(controls, /maxLength=\{8\}/);
  assert.match(controls, /id="wi-dest"/);
  assert.match(controls, /maxLength=\{2\}/);

  const table = read("src/components/benefitiq/scheme-eligibility-table.tsx");
  assert.match(table, /row\.verification_status \?\? row\.citation\?\.verification_status/);

  const breakdown = read("src/components/benefitiq/incentive-breakdown.tsx");
  assert.match(breakdown, /isOfflineEstimate/);
  assert.match(breakdown, /calculation_verification_status/);
  assert.match(breakdown, /Verification Notice/);
});

test("API client forwards exporterCategory, originCountry, and destinations", () => {
  const apiSrc = read("src/lib/api.ts");
  assert.match(apiSrc, /exporter_category/);
  assert.match(apiSrc, /origin_country/);
  assert.match(apiSrc, /origin_country_verified/);
  assert.match(apiSrc, /destinations\.join\(",\"\)/);
  assert.match(apiSrc, /\/api\/v1\/benefitiq\/evaluate\//);
});


test("TradeGraph page synchronizes activeShipment, passes shipmentId, and invalidates stale graph/compliance state", () => {
  const pageSrc = read("src/app/tradegraph/page.tsx");
  const ctxSrc = read("src/hooks/use-shipment-context.tsx");
  assert.match(ctxSrc, /hydrated:\s*boolean/);
  assert.match(pageSrc, /if\s*\(!hydrated\)\s*return;/);
  assert.match(pageSrc, /shipmentId:\s*selectedShipmentId\s*\|\|\s*activeShipment\?\.shipment_id/);
  assert.match(pageSrc, /setLiveGraph\(null\);\s*setGraph\(null\);\s*setImportEligibility\(null\);/);
});
