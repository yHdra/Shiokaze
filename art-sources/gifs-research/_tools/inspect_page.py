import re, sys
c = open(sys.argv[1], encoding="utf-8").read()
for m in re.finditer(r'"results"|"gifs"|media_formats|application/ld\+json', c):
    i = m.start()
    print("----", m.group(0), i)
    print(c[max(0, i - 250):i + 650].replace("\n", " ")[:900])
    print()
