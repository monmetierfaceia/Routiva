"""Construit bench/tasks/code.jsonl : énoncés originaux, solution de référence, tests visibles (montrés
aux modèles) et tests cachés (utilisés seulement pour la notation). Les valeurs attendues sont
calculées en exécutant la solution de référence : aucun résultat écrit à la main.
Usage : python3 -I bench/build-code-tasks.py
"""
import json, pathlib

TASKS = []

def task(tid, entry, signature, prompt, solution, visible, hidden):
    TASKS.append(dict(id=tid, entry=entry, signature=signature, prompt=prompt, solution=solution.strip(), visible=visible, hidden=hidden))

task("code-01", "compress_ranges", "compress_ranges(nums: list[int]) -> str",
 "Écris une fonction qui reçoit une liste d'entiers (non triée, avec doublons possibles) et renvoie une chaîne décrivant les entiers distincts triés sous forme de plages : les suites d'au moins 3 entiers consécutifs s'écrivent « a-b », les autres sont listés séparément, le tout séparé par des virgules sans espace. Liste vide → chaîne vide.",
 """
def compress_ranges(nums):
    xs = sorted(set(nums)); out = []; i = 0
    while i < len(xs):
        j = i
        while j + 1 < len(xs) and xs[j + 1] == xs[j] + 1: j += 1
        if j - i >= 2: out.append(f"{xs[i]}-{xs[j]}")
        else: out.extend(str(x) for x in xs[i:j + 1])
        i = j + 1
    return ",".join(out)
""", ["compress_ranges([1,2,3,5,6,8])", "compress_ranges([])"],
 ["compress_ranges([3,1,2,2])", "compress_ranges([-3,-2,-1,0,2])", "compress_ranges([10])", "compress_ranges([1,3,5,7])", "compress_ranges([5,4,3,2,1,9,10,11,12,20,21])", "compress_ranges([0,0,0])"])

task("code-02", "roman_to_int", "roman_to_int(s: str) -> int",
 "Convertis un nombre romain valide (I, V, X, L, C, D, M, avec la notation soustractive classique) en entier. La chaîne peut être en minuscules ou majuscules et entourée d'espaces.",
 """
def roman_to_int(s):
    v = dict(I=1, V=5, X=10, L=50, C=100, D=500, M=1000); s = s.strip().upper(); t = 0
    for i, c in enumerate(s):
        if i + 1 < len(s) and v[c] < v[s[i + 1]]: t -= v[c]
        else: t += v[c]
    return t
""", ["roman_to_int('XIV')", "roman_to_int('MCMXCIV')"],
 ["roman_to_int(' mmxxvi ')", "roman_to_int('III')", "roman_to_int('CDXLIV')", "roman_to_int('MMMCMXCIX')", "roman_to_int('xc')", "roman_to_int('LVIII')"])

task("code-03", "next_weekday_date", "next_weekday_date(date: str, weekday: int) -> str",
 "Étant donnée une date « AAAA-MM-JJ » et un jour de la semaine (0 = lundi … 6 = dimanche), renvoie la date (même format) du PROCHAIN jour de ce type strictement après la date donnée. N'utilise que la bibliothèque standard.",
 """
import datetime
def next_weekday_date(date, weekday):
    d = datetime.date.fromisoformat(date)
    delta = (weekday - d.weekday()) % 7 or 7
    return (d + datetime.timedelta(days=delta)).isoformat()
""", ["next_weekday_date('2026-12-03', 4)", "next_weekday_date('2026-12-03', 3)"],
 ["next_weekday_date('2024-02-28', 3)", "next_weekday_date('2023-12-31', 0)", "next_weekday_date('2100-02-27', 0)", "next_weekday_date('2000-02-28', 1)", "next_weekday_date('2026-01-04', 6)"])

task("code-04", "balanced_split", "balanced_split(weights: list[int]) -> int",
 "On partage une liste de poids entiers positifs (au plus 20 éléments) en deux groupes. Renvoie la plus petite différence absolue possible entre les sommes des deux groupes.",
 """
def balanced_split(weights):
    total = sum(weights); reach = {0}
    for w in weights: reach |= {r + w for r in reach}
    return min(abs(total - 2 * r) for r in reach)
""", ["balanced_split([1, 6, 11, 5])", "balanced_split([3])"],
 ["balanced_split([])", "balanced_split([10, 10])", "balanced_split([1, 2, 3, 4, 5, 6, 7])", "balanced_split([31, 26, 33, 21, 40])", "balanced_split([1]*19 + [100])", "balanced_split([8, 6, 5, 4, 3, 2, 99])"])

task("code-05", "wrap_text", "wrap_text(text: str, width: int) -> list[str]",
 "Découpe un texte en lignes d'au plus `width` caractères sans couper les mots (les mots sont séparés par des espaces quelconques, y compris multiples). Un mot plus long que `width` est coupé en morceaux de `width` caractères. Les lignes ne contiennent pas d'espace en début ni en fin ; un texte vide ou blanc donne une liste vide.",
 """
def wrap_text(text, width):
    lines, cur = [], ""
    for w in text.split():
        while len(w) > width:
            if cur: lines.append(cur); cur = ""
            lines.append(w[:width]); w = w[width:]
        if not w: continue
        if not cur: cur = w
        elif len(cur) + 1 + len(w) <= width: cur += " " + w
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines
""", ["wrap_text('le chat dort sur le tapis', 10)", "wrap_text('   ', 5)"],
 ["wrap_text('abcdefghij kl', 4)", "wrap_text('a  b   c', 3)", "wrap_text('mot', 3)", "wrap_text('un deux trois quatre cinq', 9)", "wrap_text('xxxxxxxxxxx', 5)", "wrap_text('ab cd', 1)"])

task("code-06", "eval_rpn", "eval_rpn(expr: str) -> int",
 "Évalue une expression en notation polonaise inverse (jetons séparés par des espaces) sur les entiers avec + - * et / . La division est entière et tronque vers zéro (comme en C). Les nombres peuvent être négatifs (ex. « -3 »).",
 """
def eval_rpn(expr):
    st = []
    for t in expr.split():
        if t in '+-*/' :
            b = st.pop(); a = st.pop()
            if t == '+': st.append(a + b)
            elif t == '-': st.append(a - b)
            elif t == '*': st.append(a * b)
            else:
                q = abs(a) // abs(b)
                st.append(q if (a >= 0) == (b >= 0) else -q)
        else: st.append(int(t))
    return st[0]
""", ["eval_rpn('2 1 + 3 *')", "eval_rpn('4 13 5 / +')"],
 ["eval_rpn('7 -2 /')", "eval_rpn('-7 2 /')", "eval_rpn('10 6 9 3 + -11 * / * 17 + 5 +')", "eval_rpn('5')", "eval_rpn('3 4 - 5 *')", "eval_rpn('-9 -4 /')"])

task("code-07", "top_k_words", "top_k_words(text: str, k: int) -> list[str]",
 "Renvoie les k mots les plus fréquents d'un texte. Un mot est une suite maximale de lettres (accents compris) ; la casse est ignorée (mots renvoyés en minuscules). En cas d'égalité de fréquence, ordre alphabétique (ordre Python des chaînes). Si moins de k mots distincts, renvoie-les tous.",
 """
import re
from collections import Counter
def top_k_words(text, k):
    c = Counter(m.lower() for m in re.findall(r"[^\\W\\d_]+", text))
    return [w for w, _ in sorted(c.items(), key=lambda x: (-x[1], x[0]))[:k]]
""", ["top_k_words('Le chat et le chien. LE chat !', 2)", "top_k_words('', 3)"],
 ["top_k_words('b a c b a', 2)", "top_k_words(\"L'été, l'été, été2 été\", 1)", "top_k_words('un deux trois', 5)", "top_k_words('x_y x-y xy', 3)", "top_k_words('Été été ÉTÉ eté', 2)"])

task("code-08", "spiral", "spiral(matrix: list[list[int]]) -> list[int]",
 "Renvoie les éléments d'une matrice rectangulaire (éventuellement vide ou à une seule ligne/colonne) parcourue en spirale dans le sens horaire en partant du coin supérieur gauche.",
 """
def spiral(m):
    out = []
    while m and m[0]:
        out += m.pop(0)
        m = [list(r) for r in zip(*m)][::-1]
    return out
""", ["spiral([[1,2,3],[4,5,6],[7,8,9]])", "spiral([])"],
 ["spiral([[1,2,3,4]])", "spiral([[1],[2],[3]])", "spiral([[1,2],[3,4],[5,6]])", "spiral([[1,2,3,4],[5,6,7,8],[9,10,11,12]])", "spiral([[]])"])

task("code-09", "merge_intervals_total", "merge_intervals_total(intervals: list[list[int]]) -> int",
 "Chaque intervalle [a, b] (a ≤ b, entiers) couvre les instants a ≤ t < b. Renvoie la durée totale couverte par l'union des intervalles.",
 """
def merge_intervals_total(iv):
    tot = 0; end = None; start = None
    for a, b in sorted(iv):
        if end is None or a > end:
            if end is not None: tot += end - start
            start, end = a, b
        else: end = max(end, b)
    if end is not None: tot += end - start
    return tot
""", ["merge_intervals_total([[1,3],[2,5],[7,8]])", "merge_intervals_total([])"],
 ["merge_intervals_total([[1,2],[2,3]])", "merge_intervals_total([[5,5],[1,1]])", "merge_intervals_total([[0,10],[2,3],[4,12],[20,21]])", "merge_intervals_total([[-5,-1],[-3,2]])", "merge_intervals_total([[3,4],[1,2],[1,2]])"])

task("code-10", "luhn_valid", "luhn_valid(number: str) -> bool",
 "Indique si une chaîne représente un numéro valide selon l'algorithme de Luhn. Les espaces sont ignorés ; tout autre caractère non numérique rend le numéro invalide ; il faut au moins 2 chiffres.",
 """
def luhn_valid(number):
    s = number.replace(' ', '')
    if len(s) < 2 or not s.isdigit() or not s.isascii(): return False
    tot = 0
    for i, ch in enumerate(reversed(s)):
        d = int(ch)
        if i % 2: d = d * 2 - 9 if d > 4 else d * 2
        tot += d
    return tot % 10 == 0
""", ["luhn_valid('4539 3195 0343 6467')", "luhn_valid('8273 1232 7352 0569')"],
 ["luhn_valid('0')", "luhn_valid(' 0 0 ')", "luhn_valid('059')", "luhn_valid('059a')", "luhn_valid('79927398713')", "luhn_valid('79927398710')", "luhn_valid('')"])

task("code-11", "shortest_path_grid", "shortest_path_grid(grid: list[str]) -> int",
 "Une grille est donnée comme liste de chaînes : « . » libre, « # » mur, « S » départ, « E » arrivée (un de chaque). On se déplace dans les 4 directions. Les cases « k » sont des clés et « D » des portes qui ne sont franchissables qu'après avoir ramassé AU MOINS une clé. Renvoie le nombre minimal de pas de S à E, ou -1 si impossible.",
 """
from collections import deque
def shortest_path_grid(grid):
    H, W = len(grid), len(grid[0])
    for r in range(H):
        for c in range(W):
            if grid[r][c] == 'S': s = (r, c)
    q = deque([(s[0], s[1], False, 0)]); seen = {(s[0], s[1], False)}
    while q:
        r, c, key, d = q.popleft()
        if grid[r][c] == 'E': return d
        for dr, dc in ((1,0),(-1,0),(0,1),(0,-1)):
            nr, nc = r + dr, c + dc
            if not (0 <= nr < H and 0 <= nc < W): continue
            ch = grid[nr][nc]
            if ch == '#' or (ch == 'D' and not key): continue
            nk = key or ch == 'k'
            if (nr, nc, nk) not in seen:
                seen.add((nr, nc, nk)); q.append((nr, nc, nk, d + 1))
    return -1
""", ["shortest_path_grid(['S.#', '..E'])", "shortest_path_grid(['S#E'])"],
 ["shortest_path_grid(['SDE', 'k..'])", "shortest_path_grid(['S.D.E'])", "shortest_path_grid(['S.D.E', 'k####'])", "shortest_path_grid(['k.S.D.E'])", "shortest_path_grid(['SE'])", "shortest_path_grid(['S...', '###.', 'E..D', '.k..'])"])

task("code-12", "parse_duration", "parse_duration(s: str) -> int",
 "Convertit une durée textuelle en secondes. Unités : « j » (jours), « h », « min », « s ». Les composantes sont dans n'importe quel ordre, éventuellement séparées par des espaces, chaque unité apparaît au plus une fois, ex. « 1h30min », « 2 j 5s », « 45min 1h ». Les nombres peuvent être décimaux avec point ou virgule (« 1,5h »), le résultat est arrondi à l'entier le plus proche. Lève ValueError si la chaîne est invalide ou vide.",
 """
import re
def parse_duration(s):
    t = s.replace(' ', '')
    if not t: raise ValueError('vide')
    units = {'j': 86400, 'h': 3600, 'min': 60, 's': 1}
    pos = 0; tot = 0.0; used = set()
    for m in re.finditer(r'(\\d+(?:[.,]\\d+)?)(min|j|h|s)', t):
        if m.start() != pos or m.group(2) in used: raise ValueError(s)
        used.add(m.group(2)); pos = m.end()
        tot += float(m.group(1).replace(',', '.')) * units[m.group(2)]
    if pos != len(t): raise ValueError(s)
    return round(tot)
""", ["parse_duration('1h30min')", "parse_duration('2 j 5s')"],
 ["parse_duration('45min 1h')", "parse_duration('1,5h')", "parse_duration('0.5min')", "parse_duration('10s')", "parse_duration('3j2h1min4s')", "parse_duration('2.25 h')"])

task("code-13", "kth_permutation", "kth_permutation(n: int, k: int) -> str",
 "Renvoie la k-ième permutation (k commence à 1) dans l'ordre lexicographique des chiffres 1..n (1 ≤ n ≤ 9), sous forme de chaîne.",
 """
from math import factorial
def kth_permutation(n, k):
    digits = [str(i) for i in range(1, n + 1)]; k -= 1; out = ''
    for i in range(n, 0, -1):
        f = factorial(i - 1); idx, k = divmod(k, f); out += digits.pop(idx)
    return out
""", ["kth_permutation(3, 3)", "kth_permutation(4, 9)"],
 ["kth_permutation(1, 1)", "kth_permutation(9, 362880)", "kth_permutation(9, 100000)", "kth_permutation(5, 1)", "kth_permutation(6, 400)"])

task("code-14", "group_anagrams_sorted", "group_anagrams_sorted(words: list[str]) -> list[list[str]]",
 "Regroupe les mots qui sont des anagrammes les uns des autres (casse ignorée, mais les mots sont renvoyés tels quels). Chaque groupe est trié (ordre Python) et sans doublon exact ; les groupes sont triés par taille décroissante puis par leur premier élément.",
 """
def group_anagrams_sorted(words):
    g = {}
    for w in words: g.setdefault(''.join(sorted(w.lower())), set()).add(w)
    groups = [sorted(v) for v in g.values()]
    return sorted(groups, key=lambda x: (-len(x), x[0]))
""", ["group_anagrams_sorted(['chien', 'niche', 'chat', 'tach'])", "group_anagrams_sorted([])"],
 ["group_anagrams_sorted(['Rome', 'more', 'mORE', 'orme', 'x'])", "group_anagrams_sorted(['ab', 'ab', 'ba'])", "group_anagrams_sorted(['a', 'b', 'c'])", "group_anagrams_sorted(['Aa', 'aA', 'b', 'B'])"])

task("code-15", "bank_ledger", "bank_ledger(ops: list[str]) -> dict",
 "Simule un registre bancaire. Opérations (chaînes) : « open NOM », « dep NOM MONTANT », « wd NOM MONTANT » (retrait), « tr SOURCE DEST MONTANT » (virement). Montants entiers positifs. Une opération invalide (compte inexistant, compte déjà ouvert, solde insuffisant, montant ≤ 0) est ignorée sans effet. Renvoie le dictionnaire des soldes finaux.",
 """
def bank_ledger(ops):
    b = {}
    for op in ops:
        p = op.split()
        try:
            if p[0] == 'open' and len(p) == 2:
                if p[1] not in b: b[p[1]] = 0
            elif p[0] == 'dep' and len(p) == 3:
                a = int(p[2])
                if p[1] in b and a > 0: b[p[1]] += a
            elif p[0] == 'wd' and len(p) == 3:
                a = int(p[2])
                if p[1] in b and 0 < a <= b[p[1]]: b[p[1]] -= a
            elif p[0] == 'tr' and len(p) == 4:
                a = int(p[3])
                if p[1] in b and p[2] in b and 0 < a <= b[p[1]] and p[1] != p[2]:
                    b[p[1]] -= a; b[p[2]] += a
        except ValueError:
            pass
    return b
""", ["bank_ledger(['open a', 'dep a 10', 'wd a 3'])", "bank_ledger(['dep a 5'])"],
 ["bank_ledger(['open a', 'open a', 'dep a 5', 'open a'])", "bank_ledger(['open a', 'open b', 'dep a 10', 'tr a b 10', 'tr a b 1'])", "bank_ledger(['open a', 'dep a -5', 'wd a 0', 'dep a 2'])", "bank_ledger(['open a', 'dep a 4', 'tr a a 2', 'tr a c 1'])", "bank_ledger(['open x', 'dep x abc', 'dep x 3'])"])

task("code-16", "count_islands_diag", "count_islands_diag(grid: list[str]) -> int",
 "Compte les îles d'une grille (« 1 » terre, « 0 » eau) où deux cases de terre sont reliées si elles se touchent par un côté OU par un coin (8 voisins). La grille peut être vide.",
 """
def count_islands_diag(grid):
    if not grid: return 0
    H, W = len(grid), len(grid[0]); seen = set(); n = 0
    for r in range(H):
        for c in range(W):
            if grid[r][c] == '1' and (r, c) not in seen:
                n += 1; st = [(r, c)]; seen.add((r, c))
                while st:
                    y, x = st.pop()
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = y + dy, x + dx
                            if 0 <= ny < H and 0 <= nx < W and grid[ny][nx] == '1' and (ny, nx) not in seen:
                                seen.add((ny, nx)); st.append((ny, nx))
    return n
""", ["count_islands_diag(['10', '01'])", "count_islands_diag([])"],
 ["count_islands_diag(['101', '000', '101'])", "count_islands_diag(['111', '101', '111'])", "count_islands_diag(['1001', '0110', '0000', '1011'])", "count_islands_diag(['0'])", "count_islands_diag(['1'*50]*50)"])

task("code-17", "format_money_fr", "format_money_fr(cents: int) -> str",
 "Formate un montant en centimes (entier, éventuellement négatif) au format français : séparateur de milliers = espace insécable fine U+202F, virgule décimale, deux décimales, suivi d'une espace insécable U+00A0 et du symbole €. Ex. 123456789 → « 1 234 567,89 € ». Les négatifs commencent par « - ».",
 """
def format_money_fr(cents):
    sign = '-' if cents < 0 else ''; cents = abs(cents)
    e, c = divmod(cents, 100)
    s = f"{e:,}".replace(',', '\\u202f')
    return f"{sign}{s},{c:02d}\\u00a0€"
""", ["format_money_fr(123456789)", "format_money_fr(5)"],
 ["format_money_fr(0)", "format_money_fr(-100000)", "format_money_fr(99999)", "format_money_fr(-7)", "format_money_fr(100000000000)"])

task("code-18", "min_coins_path", "min_coins_path(grid: list[list[int]]) -> int",
 "On part du coin supérieur gauche d'une grille d'entiers (positifs, nuls ou négatifs) et on va au coin inférieur droit en ne se déplaçant que vers la droite ou vers le bas. On doit garder un total cumulé (case de départ comprise) toujours ≥ 1 en partant d'un capital initial C. Renvoie le plus petit C ≥ 1 qui le permet.",
 """
def min_coins_path(g):
    H, W = len(g), len(g[0]); INF = float('inf')
    need = [[INF] * (W + 1) for _ in range(H + 1)]
    need[H][W - 1] = need[H - 1][W] = 1
    for r in range(H - 1, -1, -1):
        for c in range(W - 1, -1, -1):
            need[r][c] = max(1, min(need[r + 1][c], need[r][c + 1]) - g[r][c])
    return need[0][0]
""", ["min_coins_path([[-2,-3,3],[-5,-10,1],[10,30,-5]])", "min_coins_path([[0]])"],
 ["min_coins_path([[5]])", "min_coins_path([[-5]])", "min_coins_path([[1,-3,3],[0,-2,0],[-3,-3,-3]])", "min_coins_path([[0,0,0],[-1,-1,-1]])", "min_coins_path([[2,-8],[-1,-1]])"])

task("code-19", "version_compare", "version_compare(a: str, b: str) -> int",
 "Compare deux numéros de version de type « 1.10.0-beta.2 ». Partie principale : entiers séparés par des points, les zéros finaux manquants valent 0 (1.2 == 1.2.0). Suffixe optionnel après « - » : une version AVEC suffixe est inférieure à la même version sans suffixe ; deux suffixes se comparent identifiant par identifiant (séparés par des points), numériquement si les deux sont des nombres, sinon en ordre de chaînes, un identifiant numérique étant inférieur à un non numérique, et un suffixe plus court étant inférieur s'il est un préfixe de l'autre. Renvoie -1, 0 ou 1.",
 """
def version_compare(a, b):
    def split(v):
        main, _, pre = v.partition('-')
        nums = [int(x) for x in main.split('.')]
        while nums and nums[-1] == 0: nums.pop()
        return nums, (pre.split('.') if pre else None)
    (ma, pa), (mb, pb) = split(a), split(b)
    n = max(len(ma), len(mb)); ma += [0] * (n - len(ma)); mb += [0] * (n - len(mb))
    if ma != mb: return -1 if ma < mb else 1
    if pa is None and pb is None: return 0
    if pa is None: return 1
    if pb is None: return -1
    for x, y in zip(pa, pb):
        if x == y: continue
        xd, yd = x.isdigit(), y.isdigit()
        if xd and yd: return -1 if int(x) < int(y) else 1
        if xd != yd: return -1 if xd else 1
        return -1 if x < y else 1
    return (len(pa) > len(pb)) - (len(pa) < len(pb))
""", ["version_compare('1.2', '1.2.0')", "version_compare('1.10.0', '1.9.9')"],
 ["version_compare('1.0.0-alpha', '1.0.0')", "version_compare('1.0.0-alpha.1', '1.0.0-alpha')", "version_compare('1.0.0-alpha.2', '1.0.0-alpha.10')", "version_compare('1.0.0-1', '1.0.0-alpha')", "version_compare('2', '10')", "version_compare('1.0-rc.1', '1.0.0-rc.1')", "version_compare('1.0.0-beta', '1.0.0-alpha.9')"])

task("code-20", "decode_runs", "decode_runs(s: str) -> str",
 "Décode une chaîne compressée où « k[...] » répète k fois le contenu entre crochets (k entier ≥ 1, éventuellement à plusieurs chiffres), avec imbrication possible. Les autres caractères sont recopiés. Ex. « 3[a2[c]]x » → « accaccaccx ».",
 """
def decode_runs(s):
    st = [['', 1]]; num = ''
    for ch in s:
        if ch.isdigit(): num += ch
        elif ch == '[': st.append(['', int(num)]); num = ''
        elif ch == ']':
            t, k = st.pop(); st[-1][0] += t * k
        else:
            st[-1][0] += num + ch; num = ''
    return st[0][0] + num
""", ["decode_runs('3[a2[c]]x')", "decode_runs('abc')"],
 ["decode_runs('10[z]')", "decode_runs('2[ab]3[c]')", "decode_runs('')", "decode_runs('1[1[1[q]]]')", "decode_runs('x2[y3[z]]w')"])


# ---- Lot 2 (4 décembre 2026) : tâches plus dures, pièges dans les tests cachés ----

task("code-21", "max_weight_schedule", "max_weight_schedule(jobs: list[list[int]]) -> int",
 "Chaque tâche est [début, fin, gain] avec début < fin (entiers). Deux tâches sont compatibles si l'une finit au plus tard quand l'autre commence (fin ≤ début). Renvoie le gain total maximal d'un ensemble de tâches deux à deux compatibles.",
 """
import bisect
def max_weight_schedule(jobs):
    js = sorted(jobs, key=lambda j: j[1]); ends = [j[1] for j in js]; dp = [0] * (len(js) + 1)
    for i, (s, e, w) in enumerate(js):
        k = bisect.bisect_right(ends, s, 0, i)
        dp[i + 1] = max(dp[i], dp[k] + w)
    return dp[-1]
""", ["max_weight_schedule([[1,3,5],[2,5,6],[4,6,5]])", "max_weight_schedule([])"],
 ["max_weight_schedule([[1,2,1],[2,3,1],[3,4,1]])", "max_weight_schedule([[1,10,5],[1,2,3],[2,3,3],[3,10,3]])", "max_weight_schedule([[0,5,10],[0,5,7]])", "max_weight_schedule([[5,6,2],[1,5,3],[1,6,4]])", "max_weight_schedule([[i, i+3, i % 7 + 1] for i in range(40)])", "max_weight_schedule([[3,5,4],[1,3,2],[1,5,5]])"])

task("code-22", "lru_simulate", "lru_simulate(capacity: int, ops: list[list]) -> list",
 "Simule un cache LRU de capacité donnée. Opérations : [\"put\", clé, valeur] (insère ou met à jour, la clé devient la plus récente ; si le cache dépasse la capacité, on évince la moins récemment utilisée) et [\"get\", clé] (renvoie la valeur ou -1 ; une lecture réussie rend la clé la plus récente). Renvoie la liste des résultats des « get », dans l'ordre. Capacité 0 : le cache ne garde rien.",
 """
from collections import OrderedDict
def lru_simulate(capacity, ops):
    c = OrderedDict(); out = []
    for op in ops:
        if op[0] == 'put':
            if capacity == 0: continue
            k, v = op[1], op[2]
            if k in c: c.move_to_end(k)
            c[k] = v
            if len(c) > capacity: c.popitem(last=False)
        else:
            k = op[1]
            if k in c: c.move_to_end(k); out.append(c[k])
            else: out.append(-1)
    return out
""", ["lru_simulate(2, [['put',1,1],['put',2,2],['get',1],['put',3,3],['get',2],['get',3]])", "lru_simulate(1, [['get',5]])"],
 ["lru_simulate(0, [['put',1,1],['get',1]])", "lru_simulate(2, [['put',1,1],['put',1,10],['put',2,2],['put',3,3],['get',1],['get',2]])", "lru_simulate(2, [['put',1,1],['put',2,2],['put',1,5],['put',3,3],['get',2],['get',1]])", "lru_simulate(3, [['put','a',1],['get','a'],['put','b',2],['put','c',3],['put','d',4],['get','a'],['get','b']])", "lru_simulate(1, [['put',1,1],['put',2,2],['get',1],['get',2]])"])

task("code-23", "calc", "calc(expr: str) -> int",
 "Évalue une expression arithmétique entière contenant des entiers positifs, + - * /, des parenthèses, des espaces et le moins unaire (ex. « -(2+3)*-4 »). Priorités usuelles, associativité à gauche. La division est entière et tronque vers zéro. N'utilise ni eval ni exec.",
 """
def calc(expr):
    s = expr.replace(' ', ''); i = 0
    def num():
        nonlocal i
        if s[i] == '(':
            i += 1; v = add(); i += 1; return v
        if s[i] in '+-':
            sg = s[i]; i += 1; v = num(); return -v if sg == '-' else v
        j = i
        while i < len(s) and s[i].isdigit(): i += 1
        return int(s[j:i])
    def mul():
        nonlocal i
        v = num()
        while i < len(s) and s[i] in '*/':
            op = s[i]; i += 1; w = num()
            if op == '*': v *= w
            else:
                q = abs(v) // abs(w); v = q if (v >= 0) == (w >= 0) else -q
        return v
    def add():
        nonlocal i
        v = mul()
        while i < len(s) and s[i] in '+-':
            op = s[i]; i += 1; w = mul(); v = v + w if op == '+' else v - w
        return v
    return add()
""", ["calc('1 + 2 * 3')", "calc('-(2+3)*-4')"],
 ["calc('7/-2')", "calc('-7/2')", "calc('2-3-4')", "calc('100/10/3')", "calc('((((5))))')", "calc('3*(2-(4+1))*-1')", "calc('- -3')", "calc('10 - 2 * 3 + 8 / 4')"])

task("code-24", "longest_k_distinct", "longest_k_distinct(s: str, k: int) -> int",
 "Renvoie la longueur de la plus longue sous-chaîne contiguë de s contenant au plus k caractères distincts (k ≥ 0).",
 """
def longest_k_distinct(s, k):
    cnt = {}; lo = 0; best = 0
    for hi, ch in enumerate(s):
        cnt[ch] = cnt.get(ch, 0) + 1
        while len(cnt) > k:
            c = s[lo]; cnt[c] -= 1
            if not cnt[c]: del cnt[c]
            lo += 1
        best = max(best, hi - lo + 1)
    return best
""", ["longest_k_distinct('eceba', 2)", "longest_k_distinct('aa', 1)"],
 ["longest_k_distinct('', 3)", "longest_k_distinct('abc', 0)", "longest_k_distinct('abaccc', 2)", "longest_k_distinct('abcabcabc', 3)", "longest_k_distinct('aabbccdd', 1)", "longest_k_distinct('abacdbbbbbbbbe', 2)"])

task("code-25", "topo_order", "topo_order(n: int, edges: list[list[int]]) -> list[int]",
 "Les sommets sont 0..n-1 ; une arête [a, b] signifie « a doit venir avant b ». Renvoie l'ordre topologique lexicographiquement le plus petit (on choisit toujours le plus petit sommet disponible), ou une liste vide s'il y a un cycle. Les arêtes peuvent être en double.",
 """
import heapq
def topo_order(n, edges):
    adj = [set() for _ in range(n)]; indeg = [0] * n
    for a, b in edges:
        if b not in adj[a]: adj[a].add(b); indeg[b] += 1
    h = [v for v in range(n) if indeg[v] == 0]; heapq.heapify(h); out = []
    while h:
        v = heapq.heappop(h); out.append(v)
        for w in adj[v]:
            indeg[w] -= 1
            if indeg[w] == 0: heapq.heappush(h, w)
    return out if len(out) == n else []
""", ["topo_order(3, [[2,0],[2,1]])", "topo_order(2, [[0,1],[1,0]])"],
 ["topo_order(4, [])", "topo_order(4, [[3,0],[3,0],[0,1]])", "topo_order(1, [[0,0]])", "topo_order(5, [[4,1],[1,0],[3,0],[2,3]])", "topo_order(6, [[5,2],[5,0],[4,0],[4,1],[2,3],[3,1]])", "topo_order(0, [])"])

task("code-26", "jours_ouvres", "jours_ouvres(debut: str, fin: str) -> int",
 "Compte les jours ouvrés (lundi à vendredi) entre deux dates « AAAA-MM-JJ », début inclus et fin EXCLUE, en excluant les jours fériés français fixes : 1er janvier, 1er mai, 8 mai, 14 juillet, 15 août, 1er novembre, 11 novembre, 25 décembre, ainsi que le lundi de Pâques (Pâques grégorienne). Si fin ≤ début, renvoie 0.",
 """
import datetime
def _paques(y):
    a = y % 19; b = y // 100; c = y % 100; d = b // 4; e = b % 4; f = (b + 8) // 25; g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30; i = c // 4; k = c % 4; l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451; mois = (h + l - 7 * m + 114) // 31; jour = (h + l - 7 * m + 114) % 31 + 1
    return datetime.date(y, mois, jour)
def jours_ouvres(debut, fin):
    d = datetime.date.fromisoformat(debut); f = datetime.date.fromisoformat(fin); n = 0
    fixes = {(1,1),(5,1),(5,8),(7,14),(8,15),(11,1),(11,11),(12,25)}
    while d < f:
        if d.weekday() < 5 and (d.month, d.day) not in fixes and d != _paques(d.year) + datetime.timedelta(days=1): n += 1
        d += datetime.timedelta(days=1)
    return n
""", ["jours_ouvres('2026-12-21', '2026-12-28')", "jours_ouvres('2026-01-05', '2026-01-05')"],
 ["jours_ouvres('2026-04-01', '2026-04-10')", "jours_ouvres('2026-05-01', '2026-05-15')", "jours_ouvres('2027-01-01', '2028-01-01')", "jours_ouvres('2026-03-10', '2026-03-01')", "jours_ouvres('2024-03-25', '2024-04-05')", "jours_ouvres('2026-07-13', '2026-07-18')"])

task("code-27", "osa_distance", "osa_distance(a: str, b: str) -> int",
 "Distance d'édition « optimal string alignment » : insertions, suppressions, substitutions et transposition de deux caractères ADJACENTS coûtent 1 chacune, une sous-chaîne ne pouvant être modifiée qu'une fois (ex. osa_distance('ca', 'abc') == 3).",
 """
def osa_distance(a, b):
    n, m = len(a), len(b); d = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n + 1): d[i][0] = i
    for j in range(m + 1): d[0][j] = j
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            c = 0 if a[i-1] == b[j-1] else 1
            d[i][j] = min(d[i-1][j] + 1, d[i][j-1] + 1, d[i-1][j-1] + c)
            if i > 1 and j > 1 and a[i-1] == b[j-2] and a[i-2] == b[j-1]:
                d[i][j] = min(d[i][j], d[i-2][j-2] + 1)
    return d[n][m]
""", ["osa_distance('chien', 'chein')", "osa_distance('', 'abc')"],
 ["osa_distance('ca', 'abc')", "osa_distance('abcdef', 'badcfe')", "osa_distance('kitten', 'sitting')", "osa_distance('abc', 'abc')", "osa_distance('ab', 'ba')", "osa_distance('abcd', 'acbd')"])

task("code-28", "min_coins_limited", "min_coins_limited(amount: int, coins: list[list[int]]) -> int",
 "Chaque pièce est [valeur, nombre_disponible]. Renvoie le nombre minimal de pièces pour former exactement amount, ou -1 si c'est impossible. amount ≤ 10 000.",
 """
def min_coins_limited(amount, coins):
    INF = float('inf'); dp = [0] + [INF] * amount
    for v, c in coins:
        k = 1
        while c > 0:
            take = min(k, c); val = v * take
            for x in range(amount, val - 1, -1):
                if dp[x - val] + take < dp[x]: dp[x] = dp[x - val] + take
            c -= take; k *= 2
    return -1 if dp[amount] == INF else dp[amount]
""", ["min_coins_limited(11, [[5,1],[2,5],[1,1]])", "min_coins_limited(3, [[2,3]])"],
 ["min_coins_limited(0, [])", "min_coins_limited(30, [[25,1],[10,3],[1,0]])", "min_coins_limited(12, [[7,1],[5,1],[1,10]])", "min_coins_limited(100, [[1,99]])", "min_coins_limited(6, [[4,1],[3,2]])", "min_coins_limited(9999, [[1,10000],[7,500],[13,300]])"])

task("code-29", "parse_csv_line", "parse_csv_line(line: str) -> list[str]",
 "Découpe une ligne CSV (séparateur virgule) en champs. Un champ peut être entre guillemets doubles ; dans un champ entre guillemets, la virgule est un caractère normal et « \"\" » représente un guillemet. Les espaces sont conservés tels quels. Une ligne vide donne [''].",
 """
def parse_csv_line(line):
    out = []; cur = ''; i = 0; q = False
    while i < len(line):
        ch = line[i]
        if q:
            if ch == '"':
                if i + 1 < len(line) and line[i + 1] == '"': cur += '"'; i += 1
                else: q = False
            else: cur += ch
        else:
            if ch == '"': q = True
            elif ch == ',': out.append(cur); cur = ''
            else: cur += ch
        i += 1
    out.append(cur)
    return out
""", ["parse_csv_line('a,b,c')", "parse_csv_line('\"x,y\",z')"],
 ["parse_csv_line('')", "parse_csv_line(',')", "parse_csv_line('\"il dit \"\"oui\"\"\",2')", "parse_csv_line(' a , b ')", "parse_csv_line('\"\",\"\"')", "parse_csv_line('1,\"a,b,c\",\"\"\"\"')"])

task("code-30", "next_palindrome", "next_palindrome(n: str) -> str",
 "n est un entier positif écrit en décimal (jusqu'à 200 chiffres, sans zéro de tête). Renvoie, sous forme de chaîne, le plus petit palindrome décimal STRICTEMENT supérieur à n.",
 """
def next_palindrome(n):
    L = len(n)
    def mirror(s):
        h = s[:(L + 1) // 2]
        return h + h[:L // 2][::-1]
    m = mirror(n)
    if int(m) > int(n): return m
    h = str(int(n[:(L + 1) // 2]) + 1)
    if len(h) > (L + 1) // 2: return '1' + '0' * (L - 1) + '1'
    return h + h[:L // 2][::-1]
""", ["next_palindrome('123')", "next_palindrome('99')"],
 ["next_palindrome('9')", "next_palindrome('1')", "next_palindrome('808')", "next_palindrome('1991')", "next_palindrome('12921')", "next_palindrome('999999999999999999999999')", "next_palindrome('1234567890987654320')"])

def build():
    out = []
    for t in TASKS:
        ns = {}
        exec(t["solution"], ns)
        def tests(calls):
            res = []
            for call in calls:
                v = eval(call, ns)
                if isinstance(v, tuple): v = list(v)
                res.append({"call": call, "expected": v})
            return res
        out.append(dict(id=t["id"], type="code", entry=t["entry"], signature=t["signature"], prompt=t["prompt"],
                        visibleTests=tests(t["visible"]), hiddenTests=tests(t["hidden"]), solution=t["solution"]))
    p = pathlib.Path(__file__).parent / "tasks" / "code.jsonl"
    p.write_text("".join(json.dumps(o, ensure_ascii=False) + "\n" for o in out))
    print(f"{len(out)} tâches de code écrites.")

build()
