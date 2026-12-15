/* Shared KaTeX 0.16.47 renderer. Render MathML locally, without external fonts or a CDN. */
(() => {
    'use strict';
    const options = {output:'mathml', trust:false, strict:'ignore', maxExpand:250, maxSize:12};
    const commands = /\\(?:frac|sqrt|sum|prod|begin|mathrm|text|operatorname|left|right|hat|bar|tilde|log|ln|cdot|times|alpha|beta|gamma|sigma|lambda|rho|theta|quad|in|mathbf|mathbb)\b/;
    const fields = {open:'O', high:'H', low:'L', close:'C', volume:'V'};
    const labels = {
        close_return:String.raw`r_t=\frac{C_{t+1}}{C_t}-1`,
        close_return_lag:String.raw`r_t=\frac{C_{t+2}}{C_{t+1}}-1`,
    };
    const delimited = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|(?<![\\$])\$(?!\$)([^\n$]+?)\$(?!\$)/g;
    const indexed = /\b[A-Za-z][A-Za-z0-9]*_\{[^{}\n]+\}(?:\^(?:\{[^{}\n]+\}|[0-9]))?/g;

    function qlib(source) {
        const input = source.trim();
        const tokens = input.match(/\$[A-Za-z_][\w]*|[A-Za-z_][\w]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[-+*/(),^]/g) || [];
        if (tokens.join('') !== input.replace(/\s+/g,'') || tokens.length > 300) throw new Error('Unsupported expression');
        let i=0;
        const word = name => name.replaceAll('_',String.raw`\_`);
        const field = (name, lag = 0) => {
            const symbol = Object.hasOwn(fields,name) ? fields[name] : String.raw`\mathrm{` + word(name) + '}';
            return symbol + '_{t' + (lag ? (lag > 0 ? '+' : '') + lag : '') + '}';
        };
        function atom() {
            const token=tokens[i++];
            if (!token) throw new Error('Missing term');
            if (token==='-' || token==='+') {
                const child=parse(3);
                return {tex:token+child.tex, value:child.value==null?null:Number(token+child.value)};
            }
            if (token==='(') {
                const expr=parse();
                if (tokens[i++]!==')') throw new Error('Missing parenthesis');
                return {tex:String.raw`\left(`+expr.tex+String.raw`\right)`, group:expr.tex};
            }
            if (token[0]==='$') return {tex:field(token.slice(1)), field:token.slice(1)};
            if (/^(?:\d|\.)/.test(token)) {
                const [coefficient,exponent]=token.toLowerCase().split('e');
                return {tex:exponent==null?coefficient:coefficient+String.raw`\times 10^{`+Number(exponent)+'}',value:Number(token)};
            }
            if (!/^[A-Za-z_]/.test(token)) throw new Error('Invalid term');
            if (tokens[i] !== '(') return {tex:String.raw`\mathrm{`+word(token)+'}'};
            i++;
            const args=[parse()];
            while (tokens[i]===',') { i++; args.push(parse()); }
            if (tokens[i++]!==')') throw new Error('Missing function parenthesis');
            if (token==='Ref' && args.length===2 && args[0].field &&
                Number.isInteger(args[1].value) && args[1].value!==0) {
                return {tex:field(args[0].field,-args[1].value)};
            }
            return {tex:String.raw`\operatorname{`+word(token)+String.raw`}\left(`+args.map(arg=>arg.tex).join(',')+String.raw`\right)`};
        }
        const precedence={'+':1,'-':1,'*':2,'/':2,'^':4};
        function parse(min=1) {
            let left=atom();
            while ((precedence[tokens[i]] || 0)>=min) {
                const op=tokens[i++], right=parse(precedence[op]+(op==='^'?0:1));
                if (op==='/') left={tex:String.raw`\frac{`+(left.group||left.tex)+'}{'+(right.group||right.tex)+'}'};
                else if (op==='^') left={tex:'{'+left.tex+'}^{'+(right.group||right.tex)+'}'};
                else left={tex:left.tex+(op==='*'?String.raw`\cdot `:op)+right.tex};
            }
            return left;
        }
        const result=parse();
        if (i!==tokens.length) throw new Error('Unexpected tokens');
        return result.tex;
    }

    function math(tex, block=false) {
        try {
            return window.katex.renderToString(tex,{...options, displayMode:block});
        } catch {
            return '';
        }
    }

    function node(tex, block=false) {
        const el=document.createElement(block?'div':'span');
        el.className=block?'formula-block':'formula-inline';
        const rendered=math(tex,block);
        if (rendered) el.innerHTML=rendered;
        else {
            const fallback=document.createElement('details');
            const title=document.createElement('summary');
            title.textContent='此式无法排版，展开查看原始记录';
            const source=document.createElement('code');
            source.textContent=tex;
            fallback.append(title,source);
            el.append(fallback);
        }
        return el;
    }

    function splitEquations(source) {
        const blocks=[];
        let braces=0, delimiters=0, environments=0, start=0;
        for (const match of source.matchAll(/\\begin\{[^{}]+\}|\\end\{[^{}]+\}|\\left|\\right|\\q?quad\b|\\[{}]|[{}]/g)) {
            const token=match[0];
            if (token.startsWith('\\begin')) environments++;
            else if (token.startsWith('\\end')) environments--;
            else if (token==='\\left') delimiters++;
            else if (token==='\\right') delimiters--;
            else if (token==='{') braces++;
            else if (token==='}') braces--;
            else if (!braces && !environments && !delimiters && token.startsWith('\\q')) {
                const part=source.slice(start,match.index).trim().replace(/[,;]$/,'');
                if (part) blocks.push(part);
                start=match.index+token.length;
            }
        }
        const last=source.slice(start).trim();
        if (last) blocks.push(last);
        return blocks;
    }

    function prose(target, source, markIndexes) {
        if (!markIndexes) { target.append(document.createTextNode(source)); return; }
        let start=0;
        for (const match of source.matchAll(indexed)) {
            target.append(document.createTextNode(source.slice(start,match.index)));
            const tex=match[0].replace(/^sum(?=_)/,'\\sum').replace(/^(mu|sigma|beta|lambda)(?=_)/,'\\$1');
            target.append(node(tex));
            start=match.index+match[0].length;
        }
        target.append(document.createTextNode(source.slice(start)));
    }

    function text(target, value, expression=false) {
        const source=String(value || '').replace(/\\n(?=\s|[A-Z]|$)/g,'\n');
        if (expression && /[*/^]|\$[A-Za-z_]\w*/.test(source)) {
            try { target.append(node(qlib(source),true)); return; }
            catch { /* Mixed prose or TeX continues through the renderer below. */ }
        }
        const matches=[...source.matchAll(delimited)];
        if (matches.length) {
            let start=0;
            for (const match of matches) {
                prose(target,source.slice(start,match.index),expression);
                target.append(node(match.slice(1).find(part=>part!==undefined), Boolean(match[1]||match[2])));
                start=match.index+match[0].length;
            }
            prose(target,source.slice(start),expression);
        } else if (expression && commands.test(source)) {
            for (const part of splitEquations(source)) target.append(node(part,true));
        } else {
            prose(target,source,expression);
        }
    }

    function qlibHTML(source) {
        try { return math(qlib(source)); }
        catch { return ''; }
    }

    window.ResearchMath = {text, math, qlibHTML, labels};
})();
