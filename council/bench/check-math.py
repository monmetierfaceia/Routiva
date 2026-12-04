"""Recalcule indépendamment (en Python, autre code que le générateur JS) la réponse de chaque
problème de bench/tasks/math.jsonl. Sortie non nulle si une seule réponse diffère.
Usage : python3 -I bench/check-math.py"""
import datetime, json, pathlib, re, sys
from fractions import Fraction
from itertools import product

def solve(t):
    p, n = t["prompt"], list(map(int, re.findall(r"\d+", t["prompt"])))
    k = t["template"]
    if k == 1:
        N, a, b, c = n[1], n[2], n[3], n[4]
        return sum(1 for x in range(1, N + 1) if (x % a == 0 or x % b == 0) and x % c)
    if k == 2: return sum(map(int, str(n[-2] ** n[-1])))
    if k == 3: return pow(n[0], n[1], 1000)
    if k == 4:
        N, coins = n[0], n[1:]
        ways = [1] + [0] * N
        for c in coins:
            for x in range(c, N + 1): ways[x] += ways[x - c]
        return ways[N]
    if k == 5:
        y1, y2 = n[2], n[4]
        return sum(datetime.date(y, m, 13).weekday() == 4 for y in range(y1, y2 + 1) for m in range(1, 13))
    if k == 6:
        dice, _, t_ = n[0], n[1], n[2]
        rolls = list(product(range(1, 7), repeat=dice))
        return Fraction(sum(sum(r) >= t_ for r in rolls), len(rolls))
    if k == 7:
        N, s = n[1], n[2]
        return sum(1 for x in range(1, N + 1) if sum(map(int, str(x))) == s)
    if k == 8:
        v, a, f, t1, b = n[0], n[1], n[2], n[3], n[4]
        return t1 + Fraction(v - (a - f) * t1, a + b - f)

def solve_new(t):
    p, k = t["prompt"], t["template"]
    n = list(map(int, re.findall(r"\d+", p)))
    if k == 9:
        N = n[0]; d = 1; x = N; q = 2
        while q * q <= x:
            e = 0
            while x % q == 0: x //= q; e += 1
            d *= e + 1; q += 1
        return d * (2 if x > 1 else 1)
    if k == 10:
        idx, m = n[-2], n[-1]
        a, b = 0, 1
        for _ in range(idx): a, b = b, (a + b) % m
        return a
    if k == 11:
        lo, hi = n[0], n[1]
        sieve = bytearray([1]) * (hi + 1); sieve[0:2] = b"\x00\x00"
        for i in range(2, int(hi ** 0.5) + 1):
            if sieve[i]: sieve[i*i::i] = bytearray(len(sieve[i*i::i]))
        return sum(sieve[lo:hi + 1])
    if k == 12:
        d1 = datetime.date(n[2], n[1], n[0]); d2 = datetime.date(n[5], n[4], n[3])
        return (d2 - d1).days
    if k == 13:
        N = n[0]; s = 0
        while N: s += N % 7; N //= 7
        return s

bad = 0
for line in (pathlib.Path(__file__).parent / "tasks" / "math.jsonl").read_text().splitlines():
    t = json.loads(line)
    got = solve(t) if t["template"] <= 8 else solve_new(t)
    if Fraction(str(got)) != Fraction(t["answer"]):
        bad += 1; print("ÉCART", t["id"], t["answer"], got)
print(f"{'OK' if not bad else 'ÉCHEC'} : {bad} écart(s)")
sys.exit(1 if bad else 0)
