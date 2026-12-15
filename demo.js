/* The public workbench reads a fixed snapshot from this site. */
const demoScript = new URL(document.currentScript.src);
const snapshotURL = new URL('snapshot.json', demoScript);
snapshotURL.search = demoScript.search;
const demoSnapshot = fetch(snapshotURL).then(response => {
    if (!response.ok) throw new Error('Public snapshot unavailable');
    return response.json();
});

async function demoFetch(input, options = {}) {
    const path = new URL(input, location.origin).pathname;
    const data = await demoSnapshot;
    const run = data.runs[0].id;
    const research = '/api/runs/' + run;
    const bench = '/api/native/' + data.native.bundle.id;
    const cache = Object.values(data.alpha).map(job => ({
        ...job.params, key: job.key, state: job.status.state,
        succeeded: job.result.succeeded, submitted: job.result.submitted,
    }));
    let result;
    if (path === '/api/ab/lookup' && options.method === 'POST') {
        const query = JSON.parse(options.body);
        const match = cache.find(row => ['run', 'provider', 'market', 'start', 'end', 'label']
            .every(key => row[key] === query[key]));
        result = {has_result: Boolean(match), status: {state: match ? 'complete' : 'missing'}, key: match?.key};
    } else if (options.method && options.method !== 'GET') {
        return new Response(null, {status: 405});
    } else if (path === '/api/runs') result = data.runs;
    else if (path === research + '/overview') result = data.overview;
    else if (path === research + '/trace') result = data.trace;
    else if (path === research + '/trace/pool') result = data.pool;
    else if (path === research + '/trace/efficiency') result = data.efficiency;
    else if (path === research + '/trace/scenario' || path === research + '/trace/usage') {
        const url = new URL('records/' + path.split('/').at(-1) + '.json', demoScript);
        url.search = demoScript.search;
        return fetch(url, {signal: options.signal});
    } else if (path.startsWith(research + '/trace/round/')) {
        const number = Number(path.split('/').at(-1));
        if (data.trace.rounds.some(row => row.round === number)) {
            const url = new URL('records/rounds/' + number + '.json', demoScript);
            url.search = demoScript.search;
            return fetch(url, {signal: options.signal});
        }
    } else if (path === '/api/options') result = data.options;
    else if (path === bench) result = data.native;
    else if (path.startsWith(bench + '/nav/')) result = data.nav[path.slice((bench + '/nav/').length)];
    else if (path === '/api/ab/cache') result = cache;
    else if (path.startsWith('/api/ab/job/')) result = data.alpha[path.split('/').at(-1)];
    return result === undefined ? new Response(null, {status: 404}) : Response.json(result);
}

function demoLink(page) {
    const url = new URL(page, location.href);
    if (document.documentElement.lang === 'en') url.pathname = url.pathname.replace(/\.html$/, '-en.html');
    return url;
}
