"""Recalcule indépendamment (pandas non requis) les réponses de bench/tasks/data.jsonl.
Usage : python3 -I bench/check-data.py"""
import csv, io, json, pathlib, re, statistics, sys
from decimal import Decimal
bad = 0
for line in (pathlib.Path(__file__).parent / "tasks" / "data.jsonl").read_text().splitlines():
    t = json.loads(line)
    body = t["prompt"].split("\n\n")
    rows = list(csv.DictReader(io.StringIO(body[1]), delimiter=";"))
    q = body[2]
    if t["template"] == 1:
        reg, prod = re.search(r"région (\w+) pour le produit (\w)", q).groups()
        got = sum(Decimal(r["quantite"]) * Decimal(r["prix_unitaire_eur"]) for r in rows if r["region"] == reg and r["produit"] == prod)
    elif t["template"] == 2:
        reg = re.search(r"région (\w+)", q).group(1)
        got = Decimal(str(statistics.median(int(r["quantite"]) for r in rows if r["region"] == reg)))
    else:
        mois, seuil = re.search(r"mois (\d+) ont .* supérieur à (\d+)", q).groups()
        got = sum(1 for r in rows if r["mois"] == mois and Decimal(r["quantite"]) * Decimal(r["prix_unitaire_eur"]) > Decimal(seuil))
    if Decimal(str(got)) != Decimal(t["answer"]):
        bad += 1; print("ÉCART", t["id"], t["answer"], got)
print(f"{'OK' if not bad else 'ÉCHEC'} : {bad} écart(s)")
sys.exit(1 if bad else 0)
