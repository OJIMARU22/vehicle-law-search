import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from check_egov import parse, text, article_ref
import xml.etree.ElementTree as ET

class Egov(unittest.TestCase):
    def test_xml_success_and_sections(self):
        old={'lawId':'326AC0000000185','lawName':'道路運送車両法','lawType':'法律'}
        article='<Article Num="1"><ArticleCaption>目的</ArticleCaption><ArticleTitle>第一条</ArticleTitle><Paragraph Num="1"><ParagraphSentence><Sentence>確認用本文</Sentence></ParagraphSentence></Paragraph></Article>'
        xml=f'<DataRoot><Result><Code>0</Code></Result><ApplData><LawId>{old["lawId"]}</LawId><LawFullText><Law><LawBody><LawTitle>{old["lawName"]}</LawTitle><MainProvision>{"".join(article.replace('Num="1"',f'Num="{i}"',1).replace("第一条",f"第{i}条") for i in range(1,8))}</MainProvision><SupplProvision AmendLawNum="テスト">{article}</SupplProvision></LawBody></Law></LawFullText></ApplData></DataRoot>'
        doc,digest=parse(xml.encode(),old)
        self.assertEqual(len(doc['articles']),8)
        self.assertEqual(doc['articles'][0]['section'],'本文')
        self.assertEqual(doc['articles'][0]['articleNumber'],'第1条')
        self.assertEqual(doc['articles'][0]['originalArticleTitle'],'第1条')
        self.assertEqual(doc['coverage']['mainArticles'],7)
        self.assertIn('附則',doc['articles'][-1]['section'])
        with self.assertRaises(AssertionError):parse(xml.replace('<Code>0','<Code>1').encode(),old)
        with self.assertRaises(AssertionError):parse(xml.replace(old['lawId'],'bad-id').encode(),old)
    def test_ref_and_text(self):
        self.assertEqual(article_ref('32_2_3'),'第32条の2の3')
        self.assertEqual(article_ref('76_36:76_37'),'第76条の36〜第76条の37')
        with self.assertRaises(ValueError): article_ref('1_bad')
        self.assertEqual(text(ET.fromstring('<Sentence><Ruby>車<Rt>くるま</Rt></Ruby>両<Fig src="x"/></Sentence>')),'車両［図は原典参照］')
if __name__=='__main__': unittest.main()
