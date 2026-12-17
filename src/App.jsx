import { useState, useMemo, useEffect, useRef } from "react";
import { FILES, CASES } from "./data.js";
import { THEME as T } from "./theme.js";

/* ---------- звук ---------- */
let muted = false;
let actx;
const beep = (f, d = 0.15, type = "sine", when = 0) => {
	if (muted) return;
	try {
		actx = actx || new (window.AudioContext || window.webkitAudioContext)();
		const o = actx.createOscillator();
		const g = actx.createGain();
		o.type = type;
		o.frequency.value = f;
		g.gain.value = 0.07;
		o.connect(g);
		g.connect(actx.destination);
		o.start(actx.currentTime + when);
		o.stop(actx.currentTime + when + d);
	} catch (e) {}
};
const sfx = {
	ok: () => {
		beep(660);
		beep(880, 0.2, "sine", 0.12);
	},
	bad: () => beep(150, 0.3, "sawtooth"),
	pop: () => beep(520, 0.07, "triangle"),
	win: () =>
		[523, 659, 784, 1046].forEach((f, i) => beep(f, 0.22, "triangle", i * 0.1)),
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* ---------- данные ---------- */
const seasonOf = (m) =>
	[12, 1, 2].includes(m)
		? "Зима"
		: m <= 5
			? "Весна"
			: m <= 8
				? "Лето"
				: "Осень";
const derive = (f) => ({
	...f,
	season: seasonOf(+f.created.slice(5, 7)),
	size: f.sizeMB < 1 ? "до 1 МБ" : f.sizeMB <= 5 ? "1–5 МБ" : "больше 5 МБ",
	edited: f.modified > f.created ? "Да" : "Нет",
});
const ROWS = FILES.map(derive);
const vals = (row, f) => (f === "tag" ? row.tags : [row[f]]);
const passes = (row, c) => {
	const v = vals(row, c.f);
	return c.in
		? v.some((x) => c.in.includes(x))
		: !v.some((x) => c.notin.includes(x));
};
const FILTERS = [
	["type", "Тип"],
	["author", "Автор"],
	["season", "Сезон создания"],
	["size", "Размер"],
	["access", "Доступ"],
	["edited", "Правили после создания"],
	["tag", "Тег"],
];
const optionsFor = (f) => [...new Set(ROWS.flatMap((r) => vals(r, f)))];
const ICON = {
	Фото: "📷",
	Договор: "📄",
	Отчёт: "📊",
	Презентация: "🖼️",
	Аудио: "🎵",
	Таблица: "📈",
	Приказ: "📜",
};

/* ---------- мелкие компоненты ---------- */
function Confetti({ burst }) {
	const pieces = useMemo(
		() =>
			Array.from({ length: 36 }, (_, i) => ({
				left: Math.random() * 100,
				delay: Math.random() * 0.5,
				dur: 1.4 + Math.random() * 1.2,
				ch: T.confetti[i % T.confetti.length],
				size: 16 + Math.random() * 16,
			})),
		[burst],
	);
	if (!burst) return null;
	return (
		<div className="confetti" key={burst}>
			{pieces.map((p, i) => (
				<span
					key={i}
					style={{
						left: p.left + "%",
						animationDelay: p.delay + "s",
						animationDuration: p.dur + "s",
						fontSize: p.size,
					}}
				>
					{p.ch}
				</span>
			))}
		</div>
	);
}

function Mascot({ speech }) {
	return (
		<div className="mascot noprint">
			<div
				className={"mface " + speech.mood}
				key={"f" + speech.k}
				aria-hidden="true"
			>
				{T.mascot[speech.mood]}
			</div>
		</div>
	);
}

function Chip({ kind, value, selected, onSelect }) {
	return (
		<span
			draggable
			className={"dchip " + kind + (selected ? " sel" : "")}
			onDragStart={(e) =>
				e.dataTransfer.setData("text/plain", JSON.stringify({ kind, value }))
			}
			onClick={() => onSelect({ kind, value })}
		>
			{value}
		</span>
	);
}

function Palette({ kind, items, sel, setSel }) {
	return (
		<div className="palette">
			{items.map((v) => {
				const on = sel && sel.kind === kind && sel.value === v;
				return (
					<Chip
						key={v}
						kind={kind}
						value={v}
						selected={on}
						onSelect={(d) => setSel(on ? null : d)}
					/>
				);
			})}
		</div>
	);
}

function Slot({ kind, value, placeholder, onDrop, sel, err }) {
	const [over, setOver] = useState(false);
	return (
		<div
			className={
				"slot" +
				(value ? " filled" : "") +
				(over ? " over" : "") +
				(err ? " err" : "") +
				(sel && sel.kind === kind ? " ready" : "")
			}
			onDragOver={(e) => {
				e.preventDefault();
				setOver(true);
			}}
			onDragLeave={() => setOver(false)}
			onDrop={(e) => {
				e.preventDefault();
				setOver(false);
				try {
					const d = JSON.parse(e.dataTransfer.getData("text/plain"));
					if (d.kind === kind) {
						sfx.pop();
						onDrop(d.value);
					}
				} catch (x) {}
			}}
			onClick={() => {
				if (sel && sel.kind === kind) {
					sfx.pop();
					onDrop(sel.value);
				}
			}}
		>
			{value || placeholder}
		</div>
	);
}

/* ---------- Миссия 1 ---------- */
function Investigation({ api, onDone }) {
	const [ci, setCi] = useState(0);
	const [filters, setFilters] = useState({});
	const [msg, setMsg] = useState(null);
	const [solved, setSolved] = useState(false);
	const [visibleCount, setVisibleCount] = useState(ROWS.length);
	const tablewrapRef = useRef(null);
	const c = CASES[ci];
	const clueTags = new Set(
		c.clues.filter((clue) => clue.f === "tag").flatMap((clue) => clue.in || []),
	);
	const visibleTags = (row) => row.tags.filter((tag) => clueTags.has(tag));

	const shown = useMemo(
		() =>
			ROWS.filter((r) =>
				Object.entries(filters).every(
					([f, set]) => set.size === 0 || vals(r, f).some((x) => set.has(x)),
				),
			),
		[filters],
	);
	useEffect(() => {
		const tablewrap = tablewrapRef.current;
		if (!tablewrap) return undefined;

		const updateVisibleCount = () => {
			const header = tablewrap.querySelector("thead");
			const firstRow = tablewrap.querySelector("tbody tr");
			const available = tablewrap.clientHeight - (header?.getBoundingClientRect().height || 0);
			const rowHeight = firstRow?.getBoundingClientRect().height || 23;
			const nextCount = Math.max(0, Math.floor(available / rowHeight));
			setVisibleCount((count) => (count === nextCount ? count : nextCount));
		};
		updateVisibleCount();
		const observer = new ResizeObserver(updateVisibleCount);
		observer.observe(tablewrap);
		return () => observer.disconnect();
	}, [shown, visibleCount]);
	const toggle = (f, v) => {
		sfx.pop();
		const set = new Set(filters[f] || []);
		set.has(v) ? set.delete(v) : set.add(v);
		setFilters({ ...filters, [f]: set });
	};
	const choose = (row) => {
		if (solved) return;
		if (row.id === c.target) {
			setSolved(true);
			setMsg({
				ok: true,
				text: `Верно! «${row.name}» — это он. Ты нашёл файл, не открывая ни одного документа: только по метаданным.`,
			});
			api.good();
			api.cheer();
		} else {
			api.mistake();
			const bad = c.clues.find((k) => !passes(row, k));
			setMsg({
				ok: false,
				text: bad
					? `«${row.name}» не подходит. Он противоречит показанию: ${bad.text}`
					: `«${row.name}» подходит под показания, но это не тот файл. Перечитай всё внимательно.`,
			});
		}
	};
	const next = () => {
		setFilters({});
		setMsg(null);
		setSolved(false);
		ci + 1 < CASES.length ? setCi(ci + 1) : onDone();
	};

	return (
		<div className="card wide investigation-card">
			<h2>{c.title}</h2>
			<div className="witness">
				<div className="portrait">{T.witness[ci]}</div>
				<div className="speech">
					<b>{T.witnessName[ci]}</b>
					<p>{c.story}</p>
					{c.clues.map((k, i) => (
						<div key={i} className="clue">
							{k.text}
						</div>
					))}
				</div>
			</div>
			<div className="investigation-layout">
				<aside className="filter-panel">
					<h3>{T.filtersTitle}</h3>
					<div className="filters">
						{FILTERS.map(([f, label]) => (
							<div key={f} className="fgroup">
								<span className="flabel">{label}</span>
								<div className="filter-options">
									{optionsFor(f).map((o) => (
										<button
											key={o}
											className={"chip" + (filters[f]?.has(o) ? " on" : "")}
											onClick={() => toggle(f, o)}
										>
											{f === "type" ? (ICON[o] || "") + " " : ""}
											{o}
										</button>
									))}
								</div>
							</div>
						))}
						<button className="ghost reset-filters" onClick={() => setFilters({})}>
							Сбросить фильтры
						</button>
					</div>
				</aside>
				<section className="file-panel">
					<p className="count">
						Найдено файлов: {shown.length} из {ROWS.length}
						{shown.length > visibleCount && ` · показано ${Math.min(shown.length, visibleCount)}`}
					</p>
					<div className="tablewrap" ref={tablewrapRef}>
						<table>
							<thead>
								<tr>
									<th>Файл</th>
									<th>Автор</th>
									<th>Создан</th>
									<th>Изменён</th>
									<th>МБ</th>
									<th>Доступ</th>
									<th>Теги</th>
									<th></th>
								</tr>
							</thead>
							<tbody>
								{shown.slice(0, visibleCount).map((r) => (
									<tr
										key={r.id}
										className={"file-row" + (solved && r.id === c.target ? " chosen-file" : "")}
										onClick={() => choose(r)}
									>
										<td title={r.name}>
											{ICON[r.type]} {r.name}
										</td>
										<td>{r.author}</td>
										<td>{r.created}</td>
										<td>{r.modified}</td>
										<td>{r.sizeMB}</td>
										<td>{r.access}</td>
										<td title={visibleTags(r).join(", ")}>
											{visibleTags(r).join(", ") || "—"}
										</td>
										<td>
											<button className="small" onClick={(event) => { event.stopPropagation(); choose(r); }} disabled={solved}>
												Выбрать
											</button>
										</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</section>
			</div>
			<div className="investigation-footer">
				{msg && <p className={"msg investigation-msg " + (msg.ok ? "ok" : "bad")}>{msg.text}</p>}
				{solved && (
					<button onClick={next}>
						{ci + 1 < CASES.length ? "Следующее дело" : "К следующей миссии"}
					</button>
				)}
			</div>
		</div>
	);
}

/* ---------- Миссия 2 ---------- */
const REASONS = [
	"Формат файла не подходит к типу документа",
	"Изменён раньше, чем создан",
	"Размер не сходится с содержимым",
	"Такая дата ещё не наступила",
	"Доступ не соответствует чувствительности данных",
];
const CARDS = [
	{
		rows: [
			["Название", "Поход_класса"],
			["Тип", "Фото"],
			["Формат", ".mp3"],
			["Создан", "12.09.2026"],
			["Изменён", "12.09.2026"],
			["Размер", "4,2 МБ"],
			["Доступ", "Для сотрудников"],
		],
		bad: "Формат",
		reason: 0,
	},
	{
		rows: [
			["Название", "Договор_поставки"],
			["Тип", "Договор"],
			["Формат", ".pdf"],
			["Создан", "10.03.2025"],
			["Изменён", "02.11.2024"],
			["Размер", "0,9 МБ"],
			["Доступ", "Конфиденциально"],
		],
		bad: "Изменён",
		reason: 1,
	},
	{
		rows: [
			["Название", "История_школы"],
			["Тип", "Презентация"],
			["Содержимое", "40 слайдов с фото"],
			["Формат", ".pptx"],
			["Создан", "03.02.2026"],
			["Размер", "0 КБ"],
			["Доступ", "Для сотрудников"],
		],
		bad: "Размер",
		reason: 2,
	},
	{
		rows: [
			["Название", "Приказ_№7"],
			["Тип", "Приказ"],
			["Формат", ".pdf"],
			["Создан", "01.05.2027"],
			["Изменён", "не изменялся"],
			["Размер", "0,2 МБ"],
			["Доступ", "Для сотрудников"],
		],
		bad: "Создан",
		reason: 3,
	},
	{
		rows: [
			["Название", "Список_сотрудников"],
			["Содержимое", "ФИО и паспортные данные"],
			["Тип", "Таблица"],
			["Формат", ".xlsx"],
			["Создан", "15.01.2026"],
			["Размер", "0,4 МБ"],
			["Доступ", "Открытый (для всех)"],
		],
		bad: "Доступ",
		reason: 4,
	},
];

function Liar({ api, onDone }) {
	const [i, setI] = useState(0);
	const [field, setField] = useState(null);
	const [phase, setPhase] = useState("field");
	const [msg, setMsg] = useState(null);
	const card = CARDS[i];

	const clickRow = (label) => {
		if (phase !== "field") return;
		if (label === card.bad) {
			sfx.pop();
			setField(label);
			setPhase("reason");
			setMsg({
				ok: true,
				text: "Подозрительное поле найдено. Теперь объясни, что с ним не так.",
			});
		} else {
			api.mistake();
			setMsg({
				ok: false,
				text: `Поле «${label}» выглядит нормально. Ищи противоречие.`,
			});
		}
	};
	const chooseReason = (k) => {
		if (phase !== "reason") return;
		if (k === card.reason) {
			setPhase("done");
			setMsg({
				ok: true,
				text: "Верно! Метаданные должны быть согласованы между собой и с содержимым.",
			});
			api.good();
			api.cheer();
		} else {
			api.mistake();
			setMsg({ ok: false, text: "Это не та причина. Подумай ещё." });
		}
	};
	const next = () => {
		setField(null);
		setPhase("field");
		setMsg(null);
		i + 1 < CARDS.length ? setI(i + 1) : onDone();
	};

	return (
		<div className="card">
			<h2>
				Найди ложь ({i + 1}/{CARDS.length})
			</h2>
			<p>В одном поле карточки ошибка. Нажми на него, затем выбери причину.</p>
			<div className="meta">
				{phase === "done" && <div className="stamp">{T.stampText}</div>}
				{card.rows.map(([l, v]) => (
					<button
						key={l}
						className={"mrow" + (field === l ? " sel" : "")}
						onClick={() => clickRow(l)}
					>
						<span>{l}</span>
						<b>{v}</b>
					</button>
				))}
			</div>
			{phase === "reason" && (
				<div className="reasons">
					{REASONS.map((r, k) => (
						<button key={k} className="tile" onClick={() => chooseReason(k)}>
							{r}
						</button>
					))}
				</div>
			)}
			{msg && <p className={"msg " + (msg.ok ? "ok" : "bad")}>{msg.text}</p>}
			{phase === "done" && (
				<button onClick={next}>
					{i + 1 < CARDS.length ? "Дальше" : "К следующей миссии"}
				</button>
			)}
		</div>
	);
}

/* ---------- Миссия 3 ---------- */
const RULES = [
	"Финансовые документы (счета, договоры) хранятся 5 лет.",
	"Документы с персональными данными имеют доступ «Конфиденциально».",
	"Памятные и исторические материалы хранятся «Постоянно».",
	"Черновики хранятся 1 год.",
	"Материалы, опубликованные для всех (сайт, объявления), имеют доступ «Открытый».",
	"Остальное внутреннее имеет доступ «Для сотрудников».",
	"Если срок не указан правилами выше, документ хранится 3 года.",
];
const RET = ["1 год", "3 года", "5 лет", "Постоянно"];
const ACC = ["Открытый", "Для сотрудников", "Конфиденциально"];
const POLICY = [
	{
		t: "🧾 Счёт на оплату канцтоваров",
		ret: "5 лет",
		acc: "Для сотрудников",
		why: "Это финансовый документ, но персональных данных и публикации нет.",
	},
	{
		t: "📝 Анкета кандидата на работу (ФИО, адрес, телефон)",
		ret: "3 года",
		acc: "Конфиденциально",
		why: "Срок прямо не указан, а персональные данные требуют закрытого доступа.",
	},
	{
		t: "📷 Фото юбилея школы для сайта",
		ret: "Постоянно",
		acc: "Открытый",
		why: "Это памятный материал, и он опубликован для всех.",
	},
	{
		t: "✏️ Черновик приказа о каникулах",
		ret: "1 год",
		acc: "Для сотрудников",
		why: "Черновик, внутренний, не публикуется.",
	},
	{
		t: "📢 Объявление о дне открытых дверей",
		ret: "3 года",
		acc: "Открытый",
		why: "Срок не указан правилами, а объявление публикуется для всех.",
	},
	{
		t: "📄 Договор с ИП-подрядчиком (в тексте его паспортные данные)",
		ret: "5 лет",
		acc: "Конфиденциально",
		why: "Он финансовый и при этом содержит персональные данные: работают два правила сразу.",
	},
];

function Policy({ api, onDone }) {
	const [ans, setAns] = useState(POLICY.map(() => ({ ret: "", acc: "" })));
	const [res, setRes] = useState(null);
	const [sel, setSel] = useState(null);
	const set = (i, k, v) =>
		setAns(ans.map((a, j) => (j === i ? { ...a, [k]: v } : a)));

	const check = () => {
		const r = POLICY.map((p, i) => ({
			ret: ans[i].ret === p.ret,
			acc: ans[i].acc === p.acc,
		}));
		const wrong = r.reduce((s, x) => s + (x.ret ? 0 : 1) + (x.acc ? 0 : 1), 0);
		if (wrong === 0) {
			api.good();
			api.cheer();
		} else for (let k = 0; k < wrong; k++) api.mistake();
		setRes(r);
	};
	const allOk = res && res.every((x) => x.ret && x.acc);

	return (
		<div className="card wide policy-card">
			<h2>Правила архива</h2>
			<p>
				Перетащи карточки в ячейки (или нажми на карточку, потом на ячейку).
				Правила могут действовать одновременно.
			</p>
			<ol className="rules">
				{RULES.map((r) => (
					<li key={r}>{r}</li>
				))}
			</ol>
			<div className="palettes">
				<Palette kind="ret" items={RET} sel={sel} setSel={setSel} />
				<Palette kind="acc" items={ACC} sel={sel} setSel={setSel} />
			</div>
			{POLICY.map((p, i) => (
				<div key={i} className="prow">
					<div className="ptitle">{p.t}</div>
					<Slot
						kind="ret"
						value={ans[i].ret}
						placeholder="срок хранения"
						sel={sel}
						err={res && !res[i].ret}
						onDrop={(v) => set(i, "ret", v)}
					/>
					<Slot
						kind="acc"
						value={ans[i].acc}
						placeholder="доступ"
						sel={sel}
						err={res && !res[i].acc}
						onDrop={(v) => set(i, "acc", v)}
					/>
					{res && !(res[i].ret && res[i].acc) && (
						<div className="why">Что-то не так. Подумай: {p.why}</div>
					)}
				</div>
			))}
			{res && !allOk && (
				<p className="msg bad">
					Ошибки подсвечены. Перетащи другие карточки и проверь снова.
				</p>
			)}
			{allOk ? (
				<>
					<p className="msg ok">
						Всё верно! Так в организациях создаются регламенты работы с
						документами.
					</p>
					<button onClick={onDone}>К финальной миссии</button>
				</>
			) : (
				<button onClick={check} disabled={ans.some((a) => !a.ret || !a.acc)}>
					Проверить
				</button>
			)}
		</div>
	);
}

/* ---------- Миссия 4 ---------- */
const DC = [
	"title",
	"creator",
	"subject",
	"description",
	"date",
	"type",
	"format",
	"identifier",
	"language",
	"rights",
];
const MAP = [
	{
		old: "Кто сделал",
		ex: "Петрова А. И.",
		dc: "creator",
		why: "Это автор, то есть создатель ресурса.",
	},
	{
		old: "Название документа",
		ex: "Приказ о каникулах",
		dc: "title",
		why: "Имя, под которым документ известен.",
	},
	{
		old: "Когда создан",
		ex: "17.12.2026",
		dc: "date",
		why: "Любая значимая дата жизни ресурса.",
	},
	{
		old: "Тип файла",
		ex: "application/pdf",
		dc: "format",
		why: "Технический формат файла. Не путай с типом по смыслу.",
	},
	{
		old: "Номер в реестре",
		ex: "ДОК-2026-0145",
		dc: "identifier",
		why: "Уникальный код, по которому ресурс находят.",
	},
	{
		old: "Кому можно смотреть",
		ex: "Только сотрудникам",
		dc: "rights",
		why: "Условия доступа и использования.",
	},
	{
		old: "Коротко о чём",
		ex: "Приказ определяет даты зимних каникул",
		dc: "description",
		why: "Свободное краткое описание содержания.",
	},
	{
		old: "Ключевые слова",
		ex: "школа; каникулы",
		dc: "subject",
		why: "Тема, выраженная словами и ключевыми понятиями.",
	},
	{ old: "Язык текста", ex: "ru", dc: "language", why: "Язык содержимого." },
];

function Migration({ api, onDone }) {
	const [ans, setAns] = useState({});
	const [res, setRes] = useState(null);
	const [sel, setSel] = useState(null);
	const check = () => {
		const r = MAP.map((m) => ans[m.old] === m.dc);
		const wrong = r.filter((x) => !x).length;
		if (wrong === 0) {
			api.good();
			api.cheer();
		} else for (let k = 0; k < wrong; k++) api.mistake();
		setRes(r);
	};
	const allOk = res && res.every(Boolean);
	return (
		<div className="card wide migration-card">
			<h2>Миграция в новую систему</h2>
			<p>
				Старая база переезжает на стандарт Dublin Core (ISO 15836). Перетащи
				элемент стандарта к каждому старому полю. Один элемент лишний.
			</p>
			<Palette kind="dc" items={DC} sel={sel} setSel={setSel} />
			{MAP.map((m, i) => (
				<div key={m.old} className="prow">
					<div className="ptitle">
						<b>{m.old}</b>
						<br />
						<small>пример: {m.ex}</small>
					</div>
					<Slot
						kind="dc"
						value={ans[m.old]}
						placeholder="элемент Dublin Core"
						sel={sel}
						err={res && !res[i]}
						onDrop={(v) => setAns({ ...ans, [m.old]: v })}
					/>
					{res && !res[i] && <div className="why">Не то. Подумай: {m.why}</div>}
				</div>
			))}
			{allOk ? (
				<>
					<p className="msg ok">
						Миграция выполнена. Данные переехали без потерь.
					</p>
					<button onClick={onDone}>Узнать результат</button>
				</>
			) : (
				<button onClick={check} disabled={Object.keys(ans).length < MAP.length}>
					Проверить
				</button>
			)}
		</div>
	);
}

/* ---------- Каркас ---------- */
const rankOf = (s) =>
	s >= 360
		? T.ranks[0]
		: s >= 280
			? T.ranks[1]
			: s >= 180
				? T.ranks[2]
				: T.ranks[3];

export default function App() {
	const [stage, setStage] = useState(-1);
	const [mist, setMist] = useState([0, 0, 0, 0]);
	const [name, setName] = useState("");
	const [avatar, setAvatar] = useState(T.avatars[0]);
	const [mute, setMute] = useState(false);
	const [shake, setShake] = useState(false);
	const [burst, setBurst] = useState(0);
	const [speech, setSpeech] = useState({ text: T.hello, mood: "happy", k: 0 });

	const say = (text, mood = "happy") =>
		setSpeech({ text, mood, k: Date.now() });
	const api = {
		mistake: () => {
			setMist((m) => m.map((x, i) => (i === stage ? x + 1 : x)));
			sfx.bad();
			say(pick(T.bad), "sad");
			setShake(true);
			setTimeout(() => setShake(false), 450);
		},
		good: () => {
			sfx.ok();
			say(pick(T.ok));
		},
		cheer: () => {
			sfx.win();
			setBurst((b) => b + 1);
		},
	};

	useEffect(() => {
		if (stage >= 0 && stage <= 3) say(T.stageIntro[stage]);
		if (stage === 4) {
			say(T.endLine);
			setBurst((b) => b + 1);
			sfx.win();
		}
	}, [stage]);

	const mistakes = mist.reduce((a, b) => a + b, 0);
	const score = Math.max(0, 400 - mistakes * 10);
	const toggleMute = () => {
		muted = !mute;
		setMute(!mute);
	};
	const restart = () => {
		setStage(-1);
		setMist([0, 0, 0, 0]);
		say(T.hello);
	};
	const player = name.trim() || "Игрок";

	const ACH = [
		["🕵️", "Детектив", "не более 1 ошибки в расследовании", mist[0] <= 1],
		["🔍", "Острый глаз", "нашёл все ложные данные без ошибок", mist[1] === 0],
		["📜", "Знаток правил", "правила архива без ошибок", mist[2] === 0],
		["🔄", "Мастер миграции", "перенёс все поля без ошибок", mist[3] === 0],
	];

	let body;
	if (stage === -1)
		body = (
			<div className="card">
				<h1>
					{T.logo} {T.title}
				</h1>
				<p className="sub">{T.subtitle}</p>
				<p>{T.story}</p>
				<p>
					<b>Метаданные</b> — это «данные о данных»: кто создал файл, когда,
					какого он размера, кому доступен. По ним документы ищут, проверяют и
					сохраняют.
				</p>
				<input
					className="nameinput"
					placeholder="Твоё имя"
					value={name}
					maxLength={20}
					onChange={(e) => setName(e.target.value)}
				/>
				<div className="avatars">
					{T.avatars.map((a) => (
						<button
							key={a}
							className={"avatar" + (a === avatar ? " on" : "")}
							onClick={() => {
								setAvatar(a);
								sfx.pop();
							}}
						>
							{a}
						</button>
					))}
				</div>
				<button
					onClick={() => {
						sfx.ok();
						setStage(0);
					}}
				>
					{T.startBtn}
				</button>
			</div>
		);
	else if (stage === 0)
		body = <Investigation api={api} onDone={() => setStage(1)} />;
	else if (stage === 1) body = <Liar api={api} onDone={() => setStage(2)} />;
	else if (stage === 2) body = <Policy api={api} onDone={() => setStage(3)} />;
	else if (stage === 3)
		body = <Migration api={api} onDone={() => setStage(4)} />;
	else
		body = (
			<div className="final-screen">
				<div className="card cert final-certificate">
					<div className="certtitle">{T.certTitle}</div>
					<div className="certava">{avatar}</div>
					<h2>{player}</h2>
					<p className="rank">{rankOf(score)}</p>
					<p className="score">{score} из 400</p>
					<p className="small-text">
						Ошибок: {mistakes}. 17.12.2026
					</p>
				</div>
				<div className="card noprint final-details">
					<h3>Достижения</h3>
					<div className="achs">
						{ACH.map(([ic, n, d, ok]) => (
							<div key={n} className={"ach" + (ok ? " got" : "")}>
								<span className="achic">{ok ? ic : "🔒"}</span>
								<div>
									<b>{n}</b>
									<br />
									<small>{d}</small>
								</div>
							</div>
						))}
					</div>
					<p className="final-copy">
						Ты искал документы по признакам, находил противоречия в данных,
						применял регламенты и переносил данные между системами. Этим
						занимается специалист по технологическому сопровождению цифровой
						трансформации документированных сфер деятельности.
					</p>
					<button onClick={restart}>
						Играть снова
					</button>
				</div>
			</div>
		);

	return (
		<div className={"root stage" + (stage + 1) + (shake ? " shake" : "")}>
			<div className="bgfx" />
			<div className="bgfx2" />
			<div className="app">
				<div className="topbar noprint">
					{stage >= 0 && stage <= 3 && (
						<div className="progress">
							{T.stages.map((s, i) => (
								<span
									key={s}
									className={
										"step" + (i === stage ? " cur" : i < stage ? " past" : "")
									}
								>
									{i + 1}. {s}
								</span>
							))}
							<span className="step sc">
								{avatar} {player}: {score}
							</span>
						</div>
					)}
					<button className="mute" onClick={toggleMute} title="Звук">
						{mute ? "🔇" : "🔊"}
					</button>
				</div>
				{body}
			</div>
			<Confetti burst={burst} />
			<Mascot speech={speech} />
		</div>
	);
}
