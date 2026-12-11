export interface BuildingPlacement {
  id: string;
  assetUrl: string;
  position: [number, number, number];
  rotationYRad: number;
  scale: number;
}

export interface IStructureManager {
  spawnStructure(spec: BuildingPlacement): Promise<void>;
  removeStructure(id: string): void;
  dispose(): void;
}
