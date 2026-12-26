import re,json,shutil,os
from PIL import Image,ImageDraw
os.makedirs('docs',exist_ok=True)
for f in os.listdir('public'):
 if f.endswith('.html'): shutil.copy('public/'+f,'docs/'+f)
sql=open('backend/schema.sql').read()
rows=re.findall(r"\('([^']+)',\s*(\d+),\s*'([^']+)',\s*([\d.]+),\s*(\d+)\)",sql)
prods=[dict(id=i+1,name=n,price=int(p),category=c,rating=float(r),stock=int(s)) for i,(n,p,c,r,s) in enumerate(rows)]
json.dump(prods,open('docs/products.json','w'))
print('products',len(prods))
for size in (192,512):
 im=Image.new('RGB',(size,size),'#111827')
 d=ImageDraw.Draw(im); u=size/512
 d.rounded_rectangle([110*u,170*u,402*u,440*u],radius=36*u,fill='#f59e0b')
 d.arc([176*u,80*u,336*u,240*u],180,360,fill='#f59e0b',width=int(34*u))
 im.save('docs/icon-%d.png'%size)
man={"name":"Pateg Shop","short_name":"Pateg Shop","start_url":"./","scope":"./","display":"standalone","background_color":"#f6f7f9","theme_color":"#111827","icons":[{"src":"icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]}
json.dump(man,open('docs/manifest.webmanifest','w'))
print('icons+manifest ok')
head='<link rel="manifest" href="manifest.webmanifest">'
head+='<meta name="theme-color" content="#111827">'
head+='<link rel="icon" href="icon-192.png">'
head+='<link rel="apple-touch-icon" href="icon-192.png">'
reg="<script>if('serviceWorker' in navigator)"
reg+="navigator.serviceWorker.register('sw.js')</script>"
for f in ('index.html','admin.html','admin-login.html'):
 p='docs/'+f; h=open(p).read()
 h=h.replace('href="/admin-login.html"','href="admin-login.html"')
 h=h.replace('href="/admin.html"','href="admin.html"')
 h=h.replace('href="/"','href="./"')
 if 'manifest' not in h:
  h=h.replace('</head>',head+'</head>',1)
 if 'serviceWorker' not in h:
  h=h.replace('</body>',reg+'</body>',1)
 open(p,'w').write(h)
print('pages patched')
p='docs/index.html'; h=open(p).read()
new="let d;try{const r=await fetch('/api/products');"
new+="if(!r.ok)throw 0;d=await r.json();"
new+="if(!Array.isArray(d)||!d.length)throw 0;"
new+="localStorage.setItem('pateg_products',JSON.stringify(d))"
new+="}catch(e){try{d=await(await fetch('products.json')).json()}"
new+="catch(_){d=JSON.parse(localStorage.getItem('pateg_products')||'[]')}}"
pat=r"const r=await fetch\('/api/products'\);\s*const d=await r\.json\(\);"
h,n=re.subn(pat,lambda m:new,h)
print('patched',n)
open(p,'w').write(h)
print('PWA done')
