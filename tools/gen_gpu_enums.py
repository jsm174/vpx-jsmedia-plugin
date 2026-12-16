import sys

ENUMS = [
    "address_mode", "blend_factor", "blend_operation", "buffer_binding_type", "compare_function",
    "cull_mode", "feature_name", "filter_mode", "front_face", "index_format", "load_op",
    "mipmap_filter_mode", "power_preference", "primitive_topology", "query_type", "sampler_binding_type",
    "stencil_operation", "storage_texture_access", "store_op", "texture_aspect", "texture_dimension",
    "texture_format", "texture_sample_type", "texture_view_dimension", "vertex_format", "vertex_step_mode",
    "error_filter",
]

JS_OVERRIDES = {
    ("vertex_format", "unorm10__10__10__2"): "unorm10-10-10-2",
    ("vertex_format", "unorm8x4_B_G_R_A"): "unorm8x4-bgra",
    ("feature_name", "depth32_float_stencil8"): "depth32float-stencil8",
    ("feature_name", "RG11B10_ufloat_renderable"): "rg11b10ufloat-renderable",
    ("feature_name", "BGRA8_unorm_storage"): "bgra8unorm-storage",
    ("feature_name", "texture_compression_BC_sliced_3D"): "texture-compression-bc-sliced-3d",
    ("feature_name", "texture_compression_ASTC_sliced_3D"): "texture-compression-astc-sliced-3d",
    ("feature_name", "texture_formats_tier_1"): "texture-formats-tier1",
    ("feature_name", "texture_formats_tier_2"): "texture-formats-tier2",
}


def camel(name):
    return "_".join("".join(p[:1].upper() + p[1:] for p in part.split("_") if p) for part in name.split("__"))


def texture_format_js(name):
    parts = name.lower().split("_")
    if parts[0].startswith("bc") or parts[0] == "astc":
        return "-".join(parts)
    if parts[0] in ("etc2", "eac"):
        rest = parts[3:]
        return parts[0] + "-" + parts[1] + parts[2] + ("-" + "-".join(rest) if rest else "")
    out = parts[0]
    i = 1
    while i < len(parts) and parts[i] not in ("srgb", "stencil8"):
        out += parts[i]
        i += 1
    if i < len(parts):
        out += "-" + "-".join(parts[i:])
    return out


def js_name(enum, name):
    if (enum, name) in JS_OVERRIDES:
        return JS_OVERRIDES[(enum, name)]
    if enum == "texture_format":
        return texture_format_js(name)
    return name.lower().replace("_", "-")


def parse(path):
    enums = {}
    section = None
    current = None
    for line in open(path):
        if line.strip() and not line.startswith(" "):
            section = line.split(":")[0]
            continue
        if section != "enums":
            continue
        if line.startswith("  - name: "):
            current = line.split(":", 1)[1].strip()
            enums[current] = []
        elif line.startswith("      - name: ") and current:
            enums[current].append(line.split(":", 1)[1].strip())
    return enums


def main():
    enums = parse(sys.argv[1])
    out = []
    for enum in ENUMS:
        cenum = "WGPU" + camel(enum)
        out.append("static const EnumEntry k%s[] = {" % camel(enum))
        for v in enums[enum]:
            if v == "undefined":
                continue
            out.append('   { "%s", (uint32_t)%s_%s },' % (js_name(enum, v), cenum, camel(v)))
        out.append("   { nullptr, 0 }")
        out.append("};")
        out.append("")
    open(sys.argv[2], "w").write("\n".join(out))


main()
