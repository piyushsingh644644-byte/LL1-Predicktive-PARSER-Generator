from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Any
import json, sqlite3, os, copy

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "parser_lab.db")

app = FastAPI(title="LL(1) Parser Lab API")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173","http://127.0.0.1:5173"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

class AnalyzeRequest(BaseModel):
    grammar: str
    start_symbol: str = "S"
    remove_left_recursion: bool = True
    left_factoring: bool = True
    input_string: str = ""

def db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    schema = open(os.path.join(BASE, "..", "database", "schema.sql"), encoding="utf8").read()
    conn = db(); conn.executescript(schema); conn.commit(); conn.close()

def parse_raw_grammar(text):
    rules, nts = [], set()
    for line in text.splitlines():
        line=line.strip()
        if not line or line.startswith("//") or line.startswith("#"): continue
        parts = line.replace("::=", "->").split("->",1)
        if len(parts)<2: continue
        head=parts[0].strip(); nts.add(head)
        for alt in parts[1].split("|"):
            toks=alt.strip().split()
            if not toks or (len(toks)==1 and toks[0] in ("ε","e","Epsilon")): toks=["ε"]
            rules.append({"head":head,"body":toks})
    return rules, nts

def remove_left_recursion(rules, nts, logs):
    current=copy.deepcopy(rules); current_nts=list(nts)
    for A in list(current_nts):
        a=[r for r in current if r["head"]==A]
        lr=[r for r in a if r["body"] and r["body"][0]==A]
        non=[r for r in a if not r["body"] or r["body"][0]!=A]
        if lr:
            new=A+"'"
            while new in current_nts: new+="'"
            current_nts.append(new)
            logs.append(f"Detected direct left recursion in {A}. Created prime variable {new}.")
            current=[r for r in current if r["head"]!=A]
            for r in non:
                body=[new] if r["body"]==["ε"] else r["body"]+[new]
                current.append({"head":A,"body":body})
            for r in lr:
                current.append({"head":new,"body":r["body"][1:]+[new]})
            current.append({"head":new,"body":["ε"]})
    if not any("left recursion" in x.lower() for x in logs):
        logs.append("No left recursion detected.")
    return current,current_nts

def left_factor(rules, nts, logs):
    current=copy.deepcopy(rules); current_nts=list(nts)
    changed=True
    while changed:
        changed=False
        for A in list(current_nts):
            rs=[r for r in current if r["head"]==A]
            groups={}
            for r in rs:
                if r["body"]: groups.setdefault(r["body"][0],[]).append(r)
            found=None
            for prefix, group in groups.items():
                if len(group)>1: found=(prefix,group); break
            if found:
                prefix, group=found
                new=A+"'"
                while new in current_nts: new+="'"
                current_nts.append(new); changed=True
                logs.append(f"Applied left factoring on {A} for common prefix '{prefix}'. Introduced {new}.")
                current=[r for r in current if r not in group]
                current.append({"head":A,"body":[prefix,new]})
                for r in group:
                    suffix=r["body"][1:] or ["ε"]
                    current.append({"head":new,"body":suffix})
                break
    return current,current_nts

def first_sequence(seq, first, nts):
    result=set()
    if seq==["ε"]: return {"ε"}
    for i,s in enumerate(seq):
        if s=="ε": result.add("ε"); break
        if s not in nts:
            result.add(s); break
        sf=first.get(s,set())
        result |= {x for x in sf if x!="ε"}
        if "ε" not in sf: break
        if i==len(seq)-1: result.add("ε")
    return result

def compute_first(grammar, nts):
    first={nt:set() for nt in nts}
    changed=True
    while changed:
        changed=False
        for r in grammar:
            before=len(first[r["head"]])
            first[r["head"]] |= first_sequence(r["body"],first,nts)
            changed |= len(first[r["head"]])>before
    return first

def compute_follow(grammar, nts, start, first):
    follow={nt:set() for nt in nts}
    if start in follow: follow[start].add("$")
    changed=True
    while changed:
        changed=False
        for r in grammar:
            A=r["head"]; body=r["body"]
            for i,B in enumerate(body):
                if B not in nts: continue
                beta=body[i+1:]
                before=len(follow[B])
                if beta:
                    fb=first_sequence(beta,first,nts)
                    follow[B] |= {x for x in fb if x!="ε"}
                    if "ε" in fb: follow[B] |= follow[A]
                else:
                    follow[B] |= follow[A]
                changed |= len(follow[B])>before
    return follow

def build_table(grammar, nts, terminals, first, follow):
    table={nt:{t:[] for t in terminals} for nt in nts}; conflicts=[]
    for r in grammar:
        A=r["head"]; alpha=r["body"]; rule=f"{A} -> {' '.join(alpha)}"
        fa=first_sequence(alpha,first,nts)
        for a in fa:
            if a!="ε": table[A][a].append(rule)
        if "ε" in fa:
            for b in follow[A]: table[A][b].append(rule)
    for A in nts:
        for t in terminals:
            if len(table[A][t])>1:
                conflicts.append(f"Conflict at M[{A}, {t}]: Rules {{ {' | '.join(table[A][t])} }}")
    return table, conflicts

def simulate(table, nts, start, input_string):
    tokens=input_string.strip().split() if input_string.strip() else ["$"]
    if not tokens or tokens[-1]!="$": tokens.append("$")
    root={"id":0,"label":start,"children":[]}; next_id=1
    steps=[{"step":0,"stack":["$",start],"input":tokens[:],"action":"Initialize Stack with $ and Start Symbol","tree_snapshot":copy.deepcopy(root)}]
    stack=["$",start]; inp=tokens[:]; node_stack=[None,root]; step=1
    while stack and step<200:
        top=stack[-1]; cur=inp[0] if inp else "$"
        if top=="$" and cur=="$":
            steps.append({"step":step,"stack":stack[:],"input":inp[:],"action":"ACCEPT: Parsing completed successfully!","tree_snapshot":copy.deepcopy(root)})
            break
        if top==cur:
            stack.pop(); node_stack.pop(); inp.pop(0)
            steps.append({"step":step,"stack":stack[:],"input":inp[:],"action":f"Matched terminal '<b>{cur}</b>'","tree_snapshot":copy.deepcopy(root)})
        elif top not in nts:
            steps.append({"step":step,"stack":stack[:],"input":inp[:],"action":f"ERROR: Mismatch terminal '{top}' vs token '{cur}'","tree_snapshot":copy.deepcopy(root),"is_error":True}); break
        else:
            rules=table.get(top,{}).get(cur,[])
            if not rules:
                steps.append({"step":step,"stack":stack[:],"input":inp[:],"action":f"ERROR: No parsing table entry for M[{top}, {cur}]","tree_snapshot":copy.deepcopy(root),"is_error":True}); break
            rule=rules[0]; rhs=rule.split("->",1)[1].strip().split()
            stack.pop(); parent=node_stack.pop(); children=[]
            if rhs==["ε"]:
                child={"id":next_id,"label":"ε","children":[]}; next_id+=1; parent["children"].append(child)
            else:
                for sym in reversed(rhs):
                    stack.append(sym)
                    child={"id":next_id,"label":sym,"children":[]}; next_id+=1
                    children.insert(0,child); node_stack.append(child)
                parent["children"]=children
            steps.append({"step":step,"stack":stack[:],"input":inp[:],"action":f"Apply rule: <b>{rule}</b>","tree_snapshot":copy.deepcopy(root)})
        step+=1
    return {"steps":steps}

@app.on_event("startup")
def startup():
    init_db()

@app.get("/api/health")
def health(): return {"status":"ok"}

@app.post("/api/analyze")
def analyze(req: AnalyzeRequest):
    logs=[]
    grammar, nts=parse_raw_grammar(req.grammar)
    if not grammar: raise HTTPException(400,"Please enter a valid grammar.")
    if req.remove_left_recursion: grammar,nts=remove_left_recursion(grammar,nts,logs)
    if req.left_factoring: grammar,nts=left_factor(grammar,nts,logs)
    terminals=sorted({s for r in grammar for s in r["body"] if s not in nts and s!="ε"} | {"$"})
    first=compute_first(grammar,nts)
    follow=compute_follow(grammar,nts,req.start_symbol,first)
    table,conflicts=build_table(grammar,nts,terminals,first,follow)
    result={
        "processed_grammar":"\n".join(f"{r['head']} -> {' '.join(r['body'])}" for r in grammar),
        "non_terminals":sorted(nts),
        "terminals":terminals,
        "first_sets":{k:sorted(v) for k,v in first.items()},
        "follow_sets":{k:sorted(v) for k,v in follow.items()},
        "parsing_table":table,
        "is_ll1":not conflicts,
        "conflicts":conflicts,
        "transformation_logs":logs,
        "simulation":simulate(table,nts,req.start_symbol,req.input_string)
    }
    conn=db()
    conn.execute("INSERT INTO analyses(grammar,start_symbol,options,result_json) VALUES(?,?,?,?)",(req.grammar,req.start_symbol,json.dumps({"remove_left_recursion":req.remove_left_recursion,"left_factoring":req.left_factoring}),json.dumps(result)))
    conn.commit(); conn.close()
    return result

@app.get("/api/history")
def history():
    conn=db()
    rows=conn.execute("SELECT id, grammar, start_symbol, created_at FROM analyses ORDER BY id DESC LIMIT 20").fetchall()
    conn.close()
    return [dict(r) for r in rows]
