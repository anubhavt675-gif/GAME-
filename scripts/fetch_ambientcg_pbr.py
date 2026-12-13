#!/usr/bin/env python3
"""
Downloads authentic CC0 1.0 Public Domain PBR textures from ambientCG (https://ambientcg.com/)
and selective 2K hero textures from Poly Haven (https://polyhaven.com/), converts them to
GPU-friendly WebP (1K environment / 2K selective hero), packs ORM/ARM channels, and updates
local LICENSES.md manifests.
"""

import io
import json
import urllib.request
import zipfile
from pathlib import Path
from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parent.parent
ROADS_DIR = ROOT / "public" / "assets" / "textures" / "roads"
TERRAIN_DIR = ROOT / "public" / "assets" / "textures" / "terrain"
PBR_DIR = ROOT / "public" / "assets" / "pbr"

USER_AGENT = "TheLastHighway-AssetPipeline/2.0 (+https://ambientcg.com)"


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def fetch_json(url: str) -> dict:
    return json.loads(fetch_bytes(url).decode("utf-8"))


def get_ambientcg_zip_url(asset_id: str, attr: str) -> str:
    data = fetch_json(f"https://ambientcg.com/api/v2/full_json?id={asset_id}&include=downloadData")
    assets = data.get("foundAssets", [])
    if not assets:
        raise RuntimeError(f"ambientCG asset not found: {asset_id}")
    downloads = assets[0]["downloadFolders"]["default"]["downloadFiletypeCategories"]["zip"]["downloads"]
    for d in downloads:
        if d.get("attribute") == attr:
            return d["downloadLink"]
    raise RuntimeError(f"Attribute {attr} not found for ambientCG {asset_id}")


def extract_ambientcg_maps(zip_bytes: bytes) -> dict[str, Image.Image]:
    maps: dict[str, Image.Image] = {}
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        for name in zf.namelist():
            low = name.lower()
            if not (low.endswith(".jpg") or low.endswith(".png")):
                continue
            if "_color." in low:
                maps["color"] = Image.open(io.BytesIO(zf.read(name))).convert("RGB")
            elif "_normalgl." in low:
                maps["normal"] = Image.open(io.BytesIO(zf.read(name))).convert("RGB")
            elif "_roughness." in low:
                maps["roughness"] = Image.open(io.BytesIO(zf.read(name))).convert("L")
            elif "_ambientocclusion." in low:
                maps["ao"] = Image.open(io.BytesIO(zf.read(name))).convert("L")
            elif "_metalness." in low:
                maps["metalness"] = Image.open(io.BytesIO(zf.read(name))).convert("L")
    return maps


def resize_img(img: Image.Image, dim: int) -> Image.Image:
    if img.size != (dim, dim):
        return img.resize((dim, dim), Image.Resampling.LANCZOS)
    return img


def bake_subtle_ao(color: Image.Image, ao: Image.Image | None, strength: float = 0.45) -> Image.Image:
    if ao is None:
        return color
    ao_rgb = ao.resize(color.size, Image.Resampling.LANCZOS).convert("RGB")
    blended = Image.blend(Image.new("RGB", color.size, (255, 255, 255)), ao_rgb, strength)
    return ImageChops.multiply(color, blended)


def save_webp(img: Image.Image, path: Path, quality: int = 84) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, format="WEBP", quality=quality, method=4)
    size = path.stat().st_size
    print(f"  [OK] {path.relative_to(ROOT).as_posix():<62} {img.size[0]}x{img.size[1]}  {size/1024:6.1f} KB")
    return size


def process_ambientcg_roads_asphalt() -> None:
    print("=== 1. ambientCG Asphalt031 (Selective 2K Hero Highway Asphalt) ===")
    url = get_ambientcg_zip_url("Asphalt031", "2K-JPG")
    maps = extract_ambientcg_maps(fetch_bytes(url))
    albedo = bake_subtle_ao(resize_img(maps["color"], 2048), maps.get("ao"), 0.35)
    normal = resize_img(maps["normal"], 2048)
    rough = resize_img(maps["roughness"], 2048).convert("RGB")
    save_webp(albedo, ROADS_DIR / "asphalt_albedo.webp", 84)
    save_webp(normal, ROADS_DIR / "asphalt_normal.webp", 84)
    save_webp(rough, ROADS_DIR / "asphalt_roughness.webp", 82)


def process_ambientcg_terrain() -> None:
    print("\n=== 2. ambientCG Rock064 & Grass004 (1K Mountain Rock & Alpine Grass) ===")
    # Rock064 (download 1K-JPG or 2K-JPG and downsample cleanly to 1K for crisp mip detail)
    rock_url = get_ambientcg_zip_url("Rock064", "1K-JPG")
    rock_maps = extract_ambientcg_maps(fetch_bytes(rock_url))
    rock_albedo = bake_subtle_ao(resize_img(rock_maps["color"], 1024), rock_maps.get("ao"), 0.5)
    rock_normal = resize_img(rock_maps["normal"], 1024)
    rock_rough = resize_img(rock_maps["roughness"], 1024)
    save_webp(rock_albedo, TERRAIN_DIR / "himalayan_rock_albedo.webp", 84)
    save_webp(rock_normal, TERRAIN_DIR / "himalayan_rock_normal.webp", 84)
    save_webp(rock_rough.convert("RGB"), TERRAIN_DIR / "himalayan_rock_roughness.webp", 82)

    # Grass004 (1K-JPG)
    grass_url = get_ambientcg_zip_url("Grass004", "1K-JPG")
    grass_maps = extract_ambientcg_maps(fetch_bytes(grass_url))
    grass_albedo = bake_subtle_ao(resize_img(grass_maps["color"], 1024), grass_maps.get("ao"), 0.4)
    grass_normal = resize_img(grass_maps["normal"], 1024)
    grass_rough = resize_img(grass_maps["roughness"], 1024)
    save_webp(grass_albedo, TERRAIN_DIR / "alpine_grass_albedo.webp", 84)
    save_webp(grass_normal, TERRAIN_DIR / "alpine_grass_normal.webp", 84)
    save_webp(grass_rough.convert("RGB"), TERRAIN_DIR / "alpine_grass_roughness.webp", 82)

    # Rebuild terrain_roughness_pack.webp (R=grass, G=soil, B=gravel, A=rock)
    soil_r = Image.open(TERRAIN_DIR / "mountain_soil_roughness.webp").convert("L").resize((1024, 1024))
    gravel_r = Image.open(TERRAIN_DIR / "mountain_gravel_roughness.webp").convert("L").resize((1024, 1024))
    pack = Image.merge("RGBA", (grass_rough, soil_r, gravel_r, rock_rough))
    save_webp(pack, TERRAIN_DIR / "terrain_roughness_pack.webp", 84)


def process_ambientcg_concrete() -> None:
    print("\n=== 3. ambientCG Concrete048 (1K Yard Concrete Wall + Packed ARM) ===")
    url = get_ambientcg_zip_url("Concrete048", "1K-JPG")
    maps = extract_ambientcg_maps(fetch_bytes(url))
    albedo = resize_img(maps["color"], 1024)
    normal = resize_img(maps["normal"], 1024)
    rough = resize_img(maps["roughness"], 1024)
    ao = resize_img(maps["ao"], 1024) if "ao" in maps else Image.new("L", (1024, 1024), 255)
    metal = Image.new("L", (1024, 1024), 5)
    arm = Image.merge("RGB", (ao, rough, metal))
    out_dir = PBR_DIR / "buildings"
    save_webp(albedo, out_dir / "concrete_wall_albedo.webp", 84)
    save_webp(normal, out_dir / "concrete_wall_normal.webp", 84)
    save_webp(arm, out_dir / "concrete_wall_arm.webp", 82)


def process_polyhaven_2k_pavers() -> None:
    print("\n=== 4. Poly Haven interlocking_concrete_pavers (Selective 2K Hero Courtyard) ===")
    manifest = fetch_json("https://api.polyhaven.com/files/interlocking_concrete_pavers")
    out_dir = PBR_DIR / "roads"
    for ph_key, suffix in [("Diffuse", "albedo"), ("nor_gl", "normal"), ("arm", "arm")]:
        res_node = manifest[ph_key]["2k"]
        fmt_entry = res_node.get("jpg") or res_node.get("png")
        img = Image.open(io.BytesIO(fetch_bytes(fmt_entry["url"]))).convert("RGB")
        img = resize_img(img, 2048)
        save_webp(img, out_dir / f"interlocking_pavers_{suffix}.webp", 84)


def update_licenses() -> None:
    (ROADS_DIR / "LICENSES.md").write_text(
        """# Road Texture Asset Licensing & Attribution

| Local Texture Set | Source Asset ID | Source | Resolution | License |
| --- | --- | --- | --- | --- |
| `asphalt_{albedo,normal,roughness}.webp` | [`Asphalt031`](https://ambientcg.com/view?id=Asphalt031) | ambientCG | `2048x2048` WebP (2K) | CC0 1.0 Public Domain |
| `road_shoulder_{albedo,normal,roughness}.webp` | [`dry_ground_rocks`](https://polyhaven.com/a/dry_ground_rocks) | Poly Haven | `1024x1024` WebP (1K) | CC0 1.0 Public Domain |
""",
        encoding="utf-8",
    )

    (TERRAIN_DIR / "LICENSES.md").write_text(
        """# Terrain Texture Asset Licensing & Attribution

All PBR terrain texture sets in `public/assets/textures/terrain/` (`1024x1024` seamless WebP) are derived from real **CC0 1.0 Public Domain** ambientCG and Poly Haven photogrammetry materials:

| Local Texture Set | Source Asset ID | Source | Resolution | License |
| --- | --- | --- | --- | --- |
| `alpine_grass` | [`Grass004`](https://ambientcg.com/view?id=Grass004) | ambientCG | `1024x1024` WebP | CC0 1.0 Public Domain |
| `himalayan_rock` | [`Rock064`](https://ambientcg.com/view?id=Rock064) | ambientCG | `1024x1024` WebP | CC0 1.0 Public Domain |
| `mountain_soil` | [`forest_floor`](https://polyhaven.com/a/forest_floor) | Poly Haven | `1024x1024` WebP | CC0 1.0 Public Domain |
| `mountain_gravel` | [`dry_ground_rocks`](https://polyhaven.com/a/dry_ground_rocks) | Poly Haven | `1024x1024` WebP | CC0 1.0 Public Domain |
| `alpine_snow` | [`snow_02`](https://polyhaven.com/a/snow_02) | Poly Haven | `1024x1024` WebP | CC0 1.0 Public Domain |
| `terrain_roughness_pack` | Packed `RGBA` (`grass, soil, gravel, rock`) | Derived from ambientCG + Poly Haven | `1024x1024` WebP | CC0 1.0 Public Domain |
""",
        encoding="utf-8",
    )

    (PBR_DIR / "LICENSES.md").write_text(
        """# PBR Texture Assets — Licensing & Attribution

All photo-scanned PBR texture sets below (Albedo, OpenGL Normal, and ARM [AO/Roughness/Metalness]) are sourced from [Poly Haven](https://polyhaven.com/textures) and [ambientCG](https://ambientcg.com/) under the **CC0 1.0 Universal (Public Domain)** license.

| Local Base Path | Asset ID | Source | Resolution | License |
| --- | --- | --- | --- | --- |
| `/assets/pbr/roads/interlocking_pavers_{albedo,normal,arm}.webp` | [`interlocking_concrete_pavers`](https://polyhaven.com/a/interlocking_concrete_pavers) | Poly Haven | `2048x2048` WebP (2K) | CC0 1.0 |
| `/assets/pbr/warehouses/corrugated_iron_{albedo,normal,arm}.webp` | [`corrugated_iron_02`](https://polyhaven.com/a/corrugated_iron_02) | Poly Haven | `1024x1024` WebP (1K) | CC0 1.0 |
| `/assets/pbr/buildings/painted_plaster_{albedo,normal,arm}.webp` | [`painted_plaster_wall`](https://polyhaven.com/a/painted_plaster_wall) | Poly Haven | `1024x1024` WebP (1K) | CC0 1.0 |
| `/assets/pbr/buildings/concrete_wall_{albedo,normal,arm}.webp` | [`Concrete048`](https://ambientcg.com/view?id=Concrete048) | ambientCG | `1024x1024` WebP (1K) | CC0 1.0 |
| `/assets/pbr/garages/metal_plate_{albedo,normal,arm}.webp` | [`metal_plate_02`](https://polyhaven.com/a/metal_plate_02) | Poly Haven | `1024x1024` WebP (1K) | CC0 1.0 |
""",
        encoding="utf-8",
    )


def main() -> None:
    process_ambientcg_roads_asphalt()
    process_ambientcg_terrain()
    process_ambientcg_concrete()
    process_polyhaven_2k_pavers()
    update_licenses()
    print("\nAll ambientCG + Poly Haven 2K PBR assets downloaded and updated!")


if __name__ == "__main__":
    main()
