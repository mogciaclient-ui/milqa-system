import zipfile, xml.etree.ElementTree as E, sys, json
NS={'s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def sheets(path):
 with zipfile.ZipFile(path) as z:
  strings=[''.join(n.text or '' for n in t.findall('s:t',NS)+t.findall('s:r/s:t',NS)) for t in E.fromstring(z.read('xl/sharedStrings.xml')).findall('s:si',NS)] if 'xl/sharedStrings.xml' in z.namelist() else []
  for name in z.namelist():
   if name.startswith('xl/worksheets/sheet') and name.endswith('.xml'):
    rows=[]
    for row in E.fromstring(z.read(name)).findall('.//s:row',NS):
     values={}
     for c in row.findall('s:c',NS):
      v=c.find('s:v',NS); val=v.text if v is not None else ''
      if c.get('t')=='s': val=strings[int(val)] if val else ''
      elif c.get('t')=='inlineStr':val=''.join(c.find('s:is',NS).itertext())
      if val:values[c.get('r')]=val
     if values: rows.append(values)
    yield name,rows
if __name__=='__main__':
 for name,rows in sheets(sys.argv[1]):
  print(name)
  for row in rows: print(json.dumps(row,ensure_ascii=False))
