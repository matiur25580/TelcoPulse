export type DependencyLink = { sourceAssetId: string; targetAssetId: string; relationship: string };
export type AssetCriticality = "low" | "medium" | "high" | "critical";

export function hasDependencyPath(from: string, to: string, links: DependencyLink[]): boolean {
  const visited = new Set<string>();
  const queue = [from];
  while (queue.length) {
    const current = queue.shift()!;
    if (current === to) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const link of links) {
      if (link.relationship === "depends_on" && link.sourceAssetId === current && !visited.has(link.targetAssetId)) queue.push(link.targetAssetId);
    }
  }
  return false;
}

// If a dependency target fails, assets that depend on it are in the potential blast radius.
export function findImpactedAssets(rootAssetIds: string[], links: DependencyLink[]): string[] {
  const impacted = new Set<string>();
  const queue = [...new Set(rootAssetIds)];
  while (queue.length) {
    const failed = queue.shift()!;
    for (const link of links) {
      if (link.relationship !== "depends_on" || link.targetAssetId !== failed) continue;
      if (rootAssetIds.includes(link.sourceAssetId) || impacted.has(link.sourceAssetId)) continue;
      impacted.add(link.sourceAssetId);
      queue.push(link.sourceAssetId);
    }
  }
  return [...impacted];
}

export function calculateChangeRisk(input: {
  changeType: "planned" | "emergency";
  criticalities: AssetCriticality[];
  impactedAssetCount: number;
}): { score: number; band: "low" | "medium" | "high" | "critical" } {
  const base = input.changeType === "emergency" ? 35 : 15;
  const criticality = input.criticalities.reduce((max, value) => Math.max(max, ({ low: 5, medium: 12, high: 22, critical: 35 } as const)[value]), 0);
  const score = Math.min(100, base + criticality + Math.min(30, input.impactedAssetCount * 5));
  const band = score >= 80 ? "critical" : score >= 60 ? "high" : score >= 35 ? "medium" : "low";
  return { score, band };
}

export function hasWindowConflict(candidate: { start: Date; end: Date; assetIds: string[] }, existing: Array<{ start: Date; end: Date; assetIds: string[] }>): boolean {
  const assets = new Set(candidate.assetIds);
  return existing.some(item => item.assetIds.some(id => assets.has(id)) && candidate.start < item.end && item.start < candidate.end);
}
