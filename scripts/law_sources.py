"""Verified e-Gov source registry for the supported statutes."""
OFFICIAL_IDS = {
    '道路運送車両法': '326AC0000000185',
    '道路運送車両の保安基準': '326M50000800067',
}
def official_id(law):
    return OFFICIAL_IDS[law['lawName']]
