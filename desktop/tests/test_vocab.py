from bosun.vocab import collapse_material_names

ORE_IRON = "32c57a12-5de5-49b1-827a-9fd80278fbc4"
METAL_IRON = "f386a33c-ac9a-400a-a7b8-fe1fc7c8d270"
ORE_TITANIUM = "64978449-1d87-4a16-ba55-4b5f94fee217"
METAL_TITANIUM = "07570c9f-fdf6-4bca-a56b-c42809ec0e01"


def test_refined_form_wins_despite_catalog_miskind():
    # live prod rows verbatim: Iron (Metal) arrives miskinded as
    # raw_resource — being the ore's refine-target must still win,
    # or IRON captures push the ore uuid (seen live, holdings hid it)
    materials = [
        {"uuid": ORE_IRON, "name": "Iron (Ore) (UnrefinedOres)",
         "kind": "raw_resource", "refines_to_uuid": METAL_IRON},
        {"uuid": METAL_IRON, "name": "Iron (Metal)",
         "kind": "raw_resource", "refines_to_uuid": None},
        {"uuid": ORE_TITANIUM, "name": "Titanium (Ore) (UnrefinedOres)",
         "kind": "raw_resource", "refines_to_uuid": METAL_TITANIUM},
        {"uuid": METAL_TITANIUM, "name": "Titanium (Metal)",
         "kind": "refined", "refines_to_uuid": None},
    ]
    names = collapse_material_names(materials)
    assert names["IRON"] == METAL_IRON
    assert names["TITANIUM"] == METAL_TITANIUM


def test_lone_material_keeps_its_uuid():
    names = collapse_material_names([
        {"uuid": "u1", "name": "Riccite", "kind": "refined", "refines_to_uuid": None},
    ])
    assert names == {"RICCITE": "u1"}
