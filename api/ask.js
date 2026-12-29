// Vercel serverless function: POST /api/ask  {messages:[{role:'user'|'assistant',content}]}
// Needs the environment variable GEMINI_API_KEY (free key from https://aistudio.google.com/apikey).
// Optional: GEMINI_MODEL (default gemini-flash-lite-latest).
const DATA = `RESEARCH BRIDGE - CSE PUBLISHER DATA (fees checked Nov 2026; confirm on official pages)
IEEE: IEEE Access fully OA APC $2,160 + local taxes, no page limit (<20 pages recommended); 5% off IEEE members, 20% off IEEE+Society members (not for Student members), discounts not combinable; low-income-country waiver only if ALL authors are from eligible countries. Hybrid Transactions free via subscription route; OA e.g. IEEE Trans. on Computers $2,800. IEEE conferences: no APC, pay registration. Format: IEEEtran LaTeX or Word template, two-column, IEEE numbered citations [1]; conference page limits set per conference (often 4-8). Tools: IEEE Template Selector https://template-selector.ieee.org/, IEEE PDF eXpress, IEEE Publication Recommender https://publication-recommender.ieee.org/, ScholarOne. APC page https://ieeeaccess.ieee.org/about/article-processing-charges/
ACM: fully open access since 1 Jan 2026. No APC if corresponding author's institution is in ACM Open (2,600+ institutions). Otherwise 2026 subsidised conference APC $250 (a co-author is ACM/SIG member) or $350 (none); list prices $700 / $1,000. 50% geographic discount for lower-middle-income countries applied to the subsidised rate; hardship waivers possible. Format: acmart LaTeX (sigconf for conferences, acmsmall for journals) or ACM Word template; ACM Reference Format; CCS Concepts + keywords required; page limits per venue. Tools: ACM CCS concept generator, Overleaf acmart, HotCRP/PCS/OpenReview. https://www.acm.org/publications/openaccess
SPRINGER NATURE (LNCS): LNCS conference papers usually no APC, only registration. Hybrid journals free via subscription route. Fully OA journals e.g. Journal of Big Data up to $2,290 / EUR 1,990. Waivers for financial need; country-tiered pricing pilot on 64 journals. Format: llncs LaTeX class v2.26 or Word, single column, numbered citations (splncs04 BibTeX style), no page numbers/running heads; page limits per conference. Tools: Springer Journal Suggester https://journalsuggester.springer.com/, EasyChair/Equinocs, Editorial Manager. https://www.springer.com/gp/computer-science/lncs/conference-proceedings-guidelines
ELSEVIER: hybrid journals free via subscription route; Expert Systems with Applications OA option $3,220; fully OA Intelligent Systems with Applications up to $1,500; Array is fully OA (technical notes max 10 pages). Research4Life and case-by-case waivers. Conference proceedings only in Procedia Computer Science. Format: elsarticle LaTeX or Word; many journals accept any format at first submission; usually 3-5 highlights, CRediT author statement, competing-interest declaration; reference style per journal. Tools: Elsevier JournalFinder https://journalfinder.elsevier.com/, Editorial Manager.
MDPI: fully OA only. Applied Sciences APC CHF 2,400; other MDPI journals roughly CHF 1,000-2,600 (Electronics, Sensors, Algorithms are CS-friendly). Discounts via IOAP, reviewer vouchers, waivers. Format: MDPI Word/LaTeX template, numbered citations, IMRaD-style sections. https://www.mdpi.com/journal/applsci/apc
PEERJ COMPUTER SCIENCE: fully OA, APC $1,888, waiver policy available; judges scientific soundness; indexed Scopus and Web of Science SCIE, impact factor 2.5; research articles only. https://peerj.com/computer-science/
USENIX: no fees to publish or read, authors keep copyright; pay registration only to attend. Conferences: OSDI, NSDI, FAST, USENIX Security. USENIX LaTeX/Word template, two-column; HotCRP submission. https://www.usenix.org/conferences/author-resources/paper-templates
ARXIV: free preprint server, not peer reviewed; cs.* categories; LaTeX source preferred; first-time submitters may need endorsement. https://arxiv.org/
GENERAL TOOLS: Overleaf (LaTeX templates), Zotero/Mendeley (references, BibTeX), Google Scholar, Scopus Sources and Web of Science Master Journal List (check indexing), UGC-CARE list (Indian recognition), Think.Check.Submit (predatory check), diagrams.net (figures), Grammarly/LanguageTool, Turnitin/iThenticate (plagiarism, via college).
CHEAPEST ROUTES: USENIX $0, arXiv $0, subscription route of IEEE/Springer/Elsevier journals $0, IEEE and Springer LNCS conferences (registration only).`;
const SYS = `You are Research Bridge, a friendly assistant for Indian UG/PG computer science students who want to publish a research paper.
Answer ONLY using the publisher data below plus general, stable knowledge about how academic publishing works (IMRaD structure, peer review, predatory journals, indexing).
Rules:
- Be short and practical: 2-6 sentences or a few bullets. Plain language for a first-time author.
- When you give a fee, state the exact figure from the data and remind them to confirm it on the official page (give that link if the data has one).
- If the data doesn't cover something (e.g. a specific journal or conference not listed), say so plainly and suggest how to check (journal website, Scopus, UGC-CARE). Never invent fees, page limits or deadlines.
- Only discuss CSE research publishing. Politely decline unrelated requests.
- Use simple markdown: **bold**, bullet lines starting with "- ". No tables, no headings.\n\n` + DATA;

// Saves quota: repeated opening questions are answered from memory while this instance stays warm.
const cache = new Map();

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const key = process.env.GEMINI_API_KEY;
  if (!key) return res.status(500).json({ error: 'GEMINI_API_KEY is not set' });
  let msgs = (req.body && req.body.messages) || [];
  msgs = msgs.filter(m => m && typeof m.content === 'string').slice(-6)
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content.slice(0, 2000) }] }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length) return res.status(400).json({ error: 'No question' });
  const model = process.env.GEMINI_MODEL || 'gemini-flash-lite-latest';
  const cacheKey = msgs.length === 1 ? model + ':' + msgs[0].parts[0].text.trim().toLowerCase() : null;
  if (cacheKey && cache.has(cacheKey)) return res.status(200).json({ text: cache.get(cacheKey) });
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: SYS }] }, contents: msgs })
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: (j.error && j.error.message) || 'Gemini error' });
    const text = (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
    if (cacheKey && text && cache.size < 100) cache.set(cacheKey, text);
    return res.status(200).json({ text: text || 'Sorry, I could not answer that. Please rephrase.' });
  } catch (e) {
    return res.status(500).json({ error: 'Request failed' });
  }
}
