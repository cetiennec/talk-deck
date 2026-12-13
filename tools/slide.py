import re,sys
s=open(sys.argv[1]).read()
st=[m.start() for m in re.finditer(r'<section class="slide',s)]
for n in map(int,sys.argv[2:]):
    a=st[n-1]; b=s.index('</section>',a)+10
    t=s[a:b]
    t=re.sub(r'(<svg class="mj|<mjx|<svg xmlns="http://www.w3.org/2000/svg" width="[\d.]+ex").*?</svg>','<MATH/>',t,flags=re.S)
    print(f"===== FRAME {n} (line {s[:a].count(chr(10))+1})"); print(t)
