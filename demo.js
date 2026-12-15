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
    else if (path === research + '/trace/scenario') result = {};
    else if (path === research + '/trace/usage') result = data.validation;
    else if (path.startsWith(research + '/trace/round/')) {
        const number = Number(path.split('/').at(-1));
        if (data.trace.rounds.some(row => row.round === number)) {
            result = {
                pool: data.pool.find(row => row.loop_id === number - 1),
                chart: data.roundCharts[number],
                durations: data.roundDurations[number],
                versions: data.validation.completion.find(row => row.round === number)?.steps,
                elapsed: data.efficiency.checks?.find(row => row.check === `loop ${number}`)?.seconds,
            };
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

function demoText(zh, en) {
    return document.documentElement.lang === 'en' ? en : zh;
}

function renderDemoResearch(root) {
    const node = section(root, demoText('本轮研究决策', 'Research decision'));
    const direction = selected.action === 'factor' ? demoText('因子研究', 'Factor research')
        : selected.action === 'model' ? demoText('模型研究', 'Model research') : '—';
    const result = selected.accepted ? demoText('候选方案入选', 'Candidate accepted')
        : selected.evaluated ? demoText('保留原方案', 'Previous strategy retained')
        : demoText('未产生完整评估', 'No complete evaluation recorded');
    const statusLabels = {
        guard_rejected: demoText('执行准入未通过', 'Execution guard rejected the candidate'),
        backtest_failed: demoText('回测未完成', 'Backtest failed'),
        evaluated: demoText('回测已完成', 'Backtest completed'),
    };
    node.append(facts({
        [demoText('研究方向', 'Research direction')]: direction,
        [demoText('评估状态', 'Evaluation status')]: statusLabels[detail.pool?.evaluation_status] || result,
        [demoText('选择结果', 'Selection')]: result,
    }));

    // These summaries describe verified observations from the selected examples.
    const examples = {
        139: demoText(
            '本轮探索调整时序模型的校正强度。记录表明，实际回测验证的是校正增益的调整。候选的扣费年化超额收益和信息比率上升，超额最大回撤减小，方案入选。',
            'This round explored changing the strength of a correction in a time-series model. The recorded backtest evaluated the correction gain. Net annualized excess return and information ratio increased, maximum excess drawdown improved, and the candidate was accepted.'),
        182: demoText(
            '本轮检验一个组合因子对现有因子集的增量贡献。加入候选后，IC 和扣费年化超额收益均下降，超额最大回撤扩大，因此沿用原方案。',
            'This round tested the incremental contribution of a composite factor. IC and net annualized excess return fell and maximum excess drawdown widened, so the existing strategy was retained.'),
    };
    if (examples[selected.round]) {
        section(root, demoText('研究摘要（脱敏）', 'Research summary')).append(element('p', examples[selected.round]));
    }
    node.append(element('p', demoText(
        '公开版展示决策状态和经核对的脱敏摘要。纵向比较可切换到「指标与图表」。',
        'The public demo shows decision status and reviewed summaries. Use Metrics and charts for the performance comparison.'), 'muted'));
}

function renderDemoExecution(root) {
    const node = section(root, demoText('实现版本与验证', 'Implementation versions and validation'));
    const versions = detail.versions || [];
    if (!versions.length) {
        node.append(element('p', demoText('本轮暂无可公开的版本验证记录。', 'No public version checks are available for this round.'), 'muted'));
    }
    for (const step of versions) {
        const label = demoText(`版本 ${step.version} · ${step.passed}/${step.tasks} 项通过`,
            `Version ${step.version} · ${step.passed}/${step.tasks} checks passed`);
        disclosure(node, label, box => box.append(facts({
            [demoText('任务数', 'Tasks')]: step.tasks,
            [demoText('通过任务数', 'Passed')]: step.passed,
            [demoText('累计通过任务数', 'Cumulative passes')]: step.cumulative,
        })));
    }
    if (detail.durations?.length || Number.isFinite(detail.elapsed)) {
        const timing = section(root, demoText('执行耗时', 'Execution timing'));
        const labels = {
            direct_exp_gen: demoText('研究提案', 'Research proposal'),
            coding: demoText('实现与验证', 'Implementation and validation'),
            running: demoText('训练与回测', 'Training and backtest'),
            feedback: demoText('结果反馈', 'Feedback'),
            record: demoText('保存记录', 'Record results'),
        };
        const values = Object.fromEntries((detail.durations || []).map(row => [
            labels[row.phase], demoText(`${row.seconds} 秒`, `${row.seconds} s`),
        ]));
        if (Number.isFinite(detail.elapsed)) {
            values[demoText('记录的检查耗时', 'Recorded check duration')] = demoText(
                `${detail.elapsed.toFixed(2)} 秒`, `${detail.elapsed.toFixed(2)} s`);
        }
        timing.append(facts(values));
    }
    node.append(element('p', demoText(
        '公开记录保留任务验证计数和阶段耗时。原始源码、执行日志和本机时间戳未纳入此演示。',
        'The public record includes validation counts and stage durations. Source files, execution logs, and host timestamps are excluded.'), 'muted'));
}

function renderDemoScenario(root, experiment) {
    const node = section(root, demoText('公开研究配置', 'Public research configuration'));
    node.append(facts({
        [demoText('股票池', 'Universe')]: 'CSI300',
        [demoText('随机种子', 'Seed')]: experiment.seed,
        [demoText('轮数上限', 'Round limit')]: experiment.limit,
        [demoText('训练期', 'Training period')]: experiment.windows.train.join(' → '),
        [demoText('验证期', 'Validation period')]: experiment.windows.valid.join(' → '),
        [demoText('研究回测期', 'Research test period')]: experiment.windows.test.join(' → '),
    }));
    disclosure(node, demoText('六个研究 agent', 'Six research agents'), box => {
        const list = element('ul');
        for (const name of [
            demoText('探索分配', 'Exploration allocation'), demoText('结果诊断', 'Result diagnosis'),
            demoText('执行准入', 'Execution checks'), demoText('经验检索', 'Experience retrieval'),
            demoText('候选判定', 'Candidate selection'), demoText('研究规格', 'Research specification'),
        ]) list.append(element('li', name));
        box.append(list);
    });
}
