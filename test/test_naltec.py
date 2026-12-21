import sys, unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from check_naltec import parse,pdf_url
class NALTEC(unittest.TestCase):
    def test_link_restrictions(self):
        self.assertIsNotNone(pdf_url('/publication/regulation/x-att/a.pdf'))
        for url in ['https://example.com/x.pdf','https://www.naltec.go.jp/other.pdf','javascript:alert(1)','/publication/regulation/x.pdf?x=1']:
            self.assertIsNone(pdf_url(url))
    def test_index(self):
        titles={3:'最低地上高',44:'座席ベルト等',56:'乗用車の騒音防止装置'}
        html=''.join(f'<a href="/publication/regulation/abc/{i}.pdf">７-{i}、８-{i}　{titles.get(i,"試験項目")} (12.00 KB)</a>' for i in range(1,126))
        rows=parse(html);self.assertEqual(len(rows),125);self.assertEqual(rows[2]['title'],'最低地上高')
        self.assertEqual(rows[2]['section'],'第7・8章')
        with self.assertRaises(AssertionError):parse(html[:500])
if __name__=='__main__': unittest.main()
