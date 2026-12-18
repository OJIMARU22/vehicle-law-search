import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from check_egov import parse

class Egov(unittest.TestCase):
    def test_xml_success_and_sections(self):
        old={'lawId':'326AC0000000185','lawName':'道路運送車両法','lawType':'法律'}
        article='<Article Num="1"><ArticleCaption>目的</ArticleCaption><ArticleTitle>第一条</ArticleTitle><Paragraph Num="1"><ParagraphSentence><Sentence>確認用本文</Sentence></ParagraphSentence></Paragraph></Article>'
        xml=f'<DataRoot><Result><Code>0</Code></Result><ApplData><LawId>{old["lawId"]}</LawId><LawFullText><Law><LawBody><LawTitle>{old["lawName"]}</LawTitle><MainProvision>{article*7}</MainProvision><SupplProvision AmendLawNum="テスト">{article}</SupplProvision></LawBody></Law></LawFullText></ApplData></DataRoot>'
        doc,digest=parse(xml.encode(),old)
        self.assertEqual(len(doc['articles']),8)
        self.assertEqual(doc['articles'][0]['section'],'本文')
        self.assertIn('附則',doc['articles'][-1]['section'])
        with self.assertRaises(AssertionError):parse(xml.replace('<Code>0','<Code>1').encode(),old)
        with self.assertRaises(AssertionError):parse(xml.replace(old['lawId'],'bad-id').encode(),old)
if __name__=='__main__': unittest.main()
