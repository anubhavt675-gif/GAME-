#!/usr/bin/env python3
"""
Downloads properly licensed CC0 1.0 Public Domain 3D models and PBR textures from Poly Haven
(https://polyhaven.com/license), optimizes textures with Pillow for Intel Arc / WebGL2,
and packs each 3D model into a clean, self-contained GLB 2.0 binary file.
"""

import io
import json
import os
import struct
import sys
import urllib.request
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "public" / "models"
PBR_DIR = ROOT / "public" / "assets" / "pbr"

USER_AGENT = "TheLastHighway-AssetPipeline/1.0 (+https://polyhaven.com)"

# (polyhaven_id, relative_output_path_under_public_models, max_texture_dim)
MODEL_SPECS = [
    ("rollershutter_door", "garages/rollershutter_door.glb", 1024),
    ("korean_fire_extinguisher_01", "garages/korean_fire_extinguisher_01.glb", 512),
    ("rollershutter_window_01", "buildings/rollershutter_window_01.glb", 1024),
    ("exterior_aircon_unit", "buildings/exterior_aircon_unit.glb", 512),
    ("utility_box_01", "buildings/utility_box_01.glb", 512),
    ("planter_box_01", "buildings/planter_box_01.glb", 512),
    ("steel_frame_shelves_01", "warehouses/steel_frame_shelves_01.glb", 512),
    ("worn_metal_rack", "warehouses/worn_metal_rack.glb", 512),
    ("hanging_industrial_lamp", "warehouses/hanging_industrial_lamp.glb", 512),
    ("modular_metal_gutter", "warehouses/modular_metal_gutter.glb", 512),
    ("hand_truck", "warehouses/hand_truck.glb", 512),
    ("Barrel_01", "props/barrel_01.glb", 512),
    ("Barrel_02", "props/barrel_02.glb", 512),
    ("old_tyre", "props/old_tyre.glb", 512),
    ("cardboard_box_01", "props/cardboard_box_01.glb", 512),
    ("wooden_crate_01", "props/wooden_crate_01.glb", 512),
    ("security_light", "props/security_light.glb", 512),
    ("security_camera_01", "props/security_camera_01.glb", 512),
    ("shrub_02", "vegetation/shrub_02.glb", 1024),
]

# (polyhaven_id, relative_folder_under_public_assets_pbr, base_name, max_dim)
PBR_SPECS = [
    ("interlocking_concrete_pavers", "roads", "interlocking_pavers", 1024),
    ("corrugated_iron_02", "warehouses", "corrugated_iron", 1024),
    ("painted_plaster_wall", "buildings", "painted_plaster", 1024),
    ("concrete_wall_006", "buildings", "concrete_wall", 1024),
    ("metal_plate_02", "garages", "metal_plate", 1024),
]


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def fetch_json(url: str) -> dict:
    return json.loads(fetch_bytes(url).decode("utf-8"))


def pad4_zero(buf: bytearray) -> None:
    rem = len(buf) % 4
    if rem:
        buf.extend(b"\x00" * (4 - rem))


def pad4_space(data: bytes) -> bytes:
    rem = len(data) % 4
    if rem:
        return data + (b" " * (4 - rem))
    return data


def optimize_image_bytes(raw: bytes, max_dim: int, keep_alpha: bool) -> tuple[bytes, str]:
    img = Image.open(io.BytesIO(raw))
    has_alpha = (
        keep_alpha
        and (
            img.mode in ("RGBA", "LA")
            or (img.mode == "P" and "transparency" in img.info)
        )
    )
    if max(img.size) > max_dim:
        img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    out = io.BytesIO()
    if has_alpha:
        img = img.convert("RGBA")
        img.save(out, format="PNG", optimize=True)
        return out.getvalue(), "image/png"
    else:
        img = img.convert("RGB")
        img.save(out, format="JPEG", quality=82, optimize=True)
        return out.getvalue(), "image/jpeg"


def pack_polyhaven_model_to_glb(asset_id: str, out_path: Path, max_dim: int) -> int:
    manifest = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    gltf_root = manifest["gltf"]["1k"]["gltf"]
    gltf_url = gltf_root["url"]
    include_map = gltf_root.get("include", {})

    gltf_json = json.loads(fetch_bytes(gltf_url).decode("utf-8"))

    # Locate and download the primary .bin buffer
    bin_buf = bytearray()
    buffers = gltf_json.get("buffers", [])
    if buffers:
        bin_uri = buffers[0].get("uri")
        if bin_uri and bin_uri in include_map:
            bin_bytes = fetch_bytes(include_map[bin_uri]["url"])
            bin_buf.extend(bin_bytes)
        else:
            # Fallback: find any .bin key in include_map
            for k, v in include_map.items():
                if k.endswith(".bin"):
                    bin_buf.extend(fetch_bytes(v["url"]))
                    break
        pad4_zero(bin_buf)

    buffer_views = gltf_json.setdefault("bufferViews", [])
    images = gltf_json.get("images", [])

    # Preserve alpha for foliage models or any PNG/RGBA image
    keep_alpha = asset_id in ("shrub_02",)

    for img_entry in images:
        uri = img_entry.get("uri")
        if not uri:
            continue
        inc = include_map.get(uri)
        if not inc:
            # Match by basename if path differs
            base = os.path.basename(uri)
            for k, v in include_map.items():
                if os.path.basename(k) == base:
                    inc = v
                    break
        if not inc:
            raise RuntimeError(f"Missing texture URI '{uri}' in manifest for {asset_id}")

        raw_img = fetch_bytes(inc["url"])
        opt_bytes, mime = optimize_image_bytes(
            raw_img,
            max_dim=max_dim,
            keep_alpha=keep_alpha or uri.lower().endswith(".png"),
        )
        pad4_zero(bin_buf)
        offset = len(bin_buf)
        bin_buf.extend(opt_bytes)
        bv_index = len(buffer_views)
        buffer_views.append(
            {
                "buffer": 0,
                "byteOffset": offset,
                "byteLength": len(opt_bytes),
            }
        )
        del img_entry["uri"]
        img_entry["bufferView"] = bv_index
        img_entry["mimeType"] = mime

    pad4_zero(bin_buf)
    gltf_json["buffers"] = [{"byteLength": len(bin_buf)}]

    json_bytes = pad4_space(
        json.dumps(gltf_json, separators=(",", ":")).encode("utf-8")
    )
    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with open(out_path, "wb") as f:
        # GLB Header
        f.write(b"glTF")
        f.write(struct.pack("<II", 2, total_len))
        # JSON Chunk
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        # BIN Chunk
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)

    return total_len


def download_pbr_set(asset_id: str, folder: str, base_name: str, max_dim: int) -> list[tuple[str, int]]:
    manifest = fetch_json(f"https://api.polyhaven.com/files/{asset_id}")
    channel_map = [
        ("Diffuse", "albedo"),
        ("nor_gl", "normal"),
        ("arm", "arm"),
    ]
    out_dir = PBR_DIR / folder
    out_dir.mkdir(parents=True, exist_ok=True)
    results = []

    for ph_key, suffix in channel_map:
        res_node = manifest[ph_key]["1k"]
        # Prefer jpg or png
        fmt_entry = res_node.get("jpg") or res_node.get("png")
        if not fmt_entry:
            raise RuntimeError(f"No jpg/png found for {asset_id}.{ph_key}.1k")
        raw = fetch_bytes(fmt_entry["url"])
        img = Image.open(io.BytesIO(raw)).convert("RGB")
        if max(img.size) > max_dim:
            img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        out_file = out_dir / f"{base_name}_{suffix}.webp"
        img.save(out_file, format="WEBP", quality=84, method=4)
        results.append((f"/assets/pbr/{folder}/{base_name}_{suffix}.webp", out_file.stat().st_size))

    return results


def main() -> None:
    model_records = []
    print("=== Downloading & packing 19 Poly Haven CC0 3D GLB models ===")
    for asset_id, rel_path, max_dim in MODEL_SPECS:
        out_path = MODELS_DIR / rel_path
        size = pack_polyhaven_model_to_glb(asset_id, out_path, max_dim)
        # Verify GLB magic header
        with open(out_path, "rb") as f:
            magic = f.read(4)
        if magic != b"glTF":
            raise RuntimeError(f"Invalid GLB header in {out_path}")
        print(f"  [OK] {rel_path:<46} {size/1024:7.1f} KB  (source: {asset_id})")
        model_records.append((asset_id, f"/models/{rel_path}", size))

    pbr_records = []
    print("\n=== Downloading & converting 5 Poly Haven CC0 PBR texture sets (15 WebP maps) ===")
    for asset_id, folder, base_name, max_dim in PBR_SPECS:
        files = download_pbr_set(asset_id, folder, base_name, max_dim)
        for url_path, size in files:
            print(f"  [OK] {url_path:<56} {size/1024:6.1f} KB")
            pbr_records.append((asset_id, url_path, size))

    # Write LICENSES.md files
    models_license = [
        "# 3D Model Assets — Licensing & Attribution",
        "",
        "All Sharma Transport Yard 3D GLB models below are sourced from [Poly Haven](https://polyhaven.com/models) under the **CC0 1.0 Universal (Public Domain)** license.",
        "",
        "| Local Path | Poly Haven Asset ID | Source URL | Size | License |",
        "| --- | --- | --- | ---: | --- |",
    ]
    for asset_id, url_path, size in model_records:
        models_license.append(
            f"| `{url_path}` | `{asset_id}` | https://polyhaven.com/a/{asset_id} | {size/1024:.1f} KB | CC0 1.0 |"
        )
    (MODELS_DIR / "LICENSES.md").write_text("\n".join(models_license) + "\n", encoding="utf-8")

    pbr_license = [
        "# PBR Texture Assets — Licensing & Attribution",
        "",
        "All photo-scanned PBR texture sets below (Albedo, OpenGL Normal, and ARM [AO/Roughness/Metalness]) are sourced from [Poly Haven](https://polyhaven.com/textures) under the **CC0 1.0 Universal (Public Domain)** license.",
        "",
        "| Local Path | Poly Haven Asset ID | Source URL | Size | License |",
        "| --- | --- | --- | ---: | --- |",
    ]
    for asset_id, url_path, size in pbr_records:
        pbr_license.append(
            f"| `{url_path}` | `{asset_id}` | https://polyhaven.com/a/{asset_id} | {size/1024:.1f} KB | CC0 1.0 |"
        )
    (PBR_DIR / "LICENSES.md").write_text("\n".join(pbr_license) + "\n", encoding="utf-8")

    print(f"\nDone! Packed {len(model_records)} GLB models and {len(pbr_records)} PBR WebP maps.")


if __name__ == "__main__":
    main()
