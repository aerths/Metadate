import { Fragment, useState, useMemo, useEffect, useRef } from "react";
import { FILES, CASES } from "./data.js";
import { THEME as T } from "./theme.js";
import introImage from "./images/metadate.jpg";
import mariaIcon from "./images/icon_maria.jpg";
import irinaIcon from "./images/icon_irina.jpg";
import petrIcon from "./images/icon_petr.jpg";
import liarBackground from "./images/bckgr.jpg";

const shuffle = (items) => {
	const result = [...items];
	for (let i = result.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
};

/* ---------- данные ---------- */
const derive = (f) => ({
	...f,
	year: f.created.slice(0, 4),
	size: f.sizeMB < 1 ? "до 1 МБ" : f.sizeMB <= 5 ? "1–5 МБ" : "больше 5 МБ",
	edited: f.modified > f.created ? "Да" : "Нет",
});
const ROWS = FILES.map(derive);
const vals = (row, f) => [row[f]];
const passes = (row, c) => {
	const v = vals(row, c.f);
	return c.in
		? v.some((x) => c.in.includes(x))
		: !v.some((x) => c.notin.includes(x));
};
const FILTERS = [
	["type", "Тип"],
	["author", "Автор"],
	["year", "Год создания"],
	["size", "Размер"],
	["access", "Доступ"],
	["edited", "Правили после создания"],
];
const optionsFor = (f) => {
	const options = [...new Set(ROWS.flatMap((r) => vals(r, f)))];
	if (f === "edited") return ["Да", "Нет"];
	return f === "year" ? options.sort((a, b) => Number(a) - Number(b)) : options;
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
						onDrop(d.value);
					}
				} catch (x) {}
			}}
			onClick={() => {
				if (sel && sel.kind === kind) {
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
	const [fileOrder, setFileOrder] = useState(() => shuffle(ROWS));
	const [visibleCount, setVisibleCount] = useState(ROWS.length);
	const tablewrapRef = useRef(null);
	const c = CASES[ci];
	const shown = useMemo(
		() =>
			fileOrder.filter((r) =>
				Object.entries(filters).every(
					([f, set]) => set.size === 0 || vals(r, f).some((x) => set.has(x)),
				),
			),
		[filters, fileOrder],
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
		setFileOrder(shuffle(ROWS));
		ci + 1 < CASES.length ? setCi(ci + 1) : onDone();
	};

	return (
		<div className="card wide investigation-card">
			<h2>{c.title} ({ci + 1}/{CASES.length})</h2>
			<div className="witness">
				<div className={"portrait" + (ci < 3 ? " portrait-photo" : "")}>
					{ci === 0 ? (
						<img src={mariaIcon} alt="Мария" />
					) : ci === 1 ? (
						<img src={irinaIcon} alt="Ирина" />
					) : ci === 2 ? (
						<img src={petrIcon} alt="Пётр" />
					) : (
						T.witness[ci]
					)}
				</div>
				<div className="speech">
					<b>{T.witnessName[ci]}</b>
					<p className="investigation-instruction">Найдите документ по имеющимся сведениям.</p>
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
						Найдено файлов: {shown.length} из {fileOrder.length}
						{shown.length > visibleCount}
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
											{r.name}
										</td>
										<td>{r.author}</td>
										<td>{r.created}</td>
										<td>{r.modified}</td>
										<td>{r.sizeMB}</td>
										<td>{r.access}</td>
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
				{msg && !msg.ok && <p className="msg investigation-msg bad">{msg.text}</p>}
				{solved && (
					<button className="action-button" onClick={next}>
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
	"Такая дата не корректна",
	"Доступ не соответствует данным",
];
const REASON_DETAILS = [
	"Формат MP3 предназначен для звука, а фотографию нужно хранить в графическом формате, например JPG или PNG.",
	"Дата изменения не может быть раньше даты создания: файл не мог измениться до своего появления.",
	"Презентация из 40 слайдов с фотографиями не может занимать 0 КБ — размер не соответствует содержимому.",
	"Первый цифровой документ был создан лишь 4 июля 1971 года (Декларация независимости США в проекте «Гутенберг»). Дата создания должна быть правдоподобной и согласовываться с контекстом документа.",
	"В списке есть ФИО и паспортные данные, поэтому открытый доступ небезопасен — доступ должен быть ограничен.",
];
const CARDS = [
	{
		rows: [
			["Название", "Коллаж"],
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
			["Создан", "01.05.1917"],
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
			["Доступ", "В общем доступе"],
		],
		bad: "Доступ",
		reason: 4,
	},
];
const MAX_SCORE = (2 + CASES.length + CARDS.length) * 10;

function Liar({ api, onDone }) {
	const [i, setI] = useState(0);
	const [field, setField] = useState(null);
	const [phase, setPhase] = useState("field");
	const [msg, setMsg] = useState(null);
	const card = CARDS[i];

	const clickRow = (label) => {
		if (phase !== "field") return;
		if (label === card.bad) {
			setField(label);
			setPhase("done");
			setMsg({
				ok: true,
				text: `${REASONS[card.reason]}. ${REASON_DETAILS[card.reason]}`,
			});
			api.cheer();
		} else {
			setField(label);
			api.mistake();
			setMsg({
				ok: false,
				text: `Поле «${label}» выглядит нормально. Ищи противоречие.`,
			});
		}
	};
	const next = () => {
		setField(null);
		setPhase("field");
		setMsg(null);
		i + 1 < CARDS.length ? setI(i + 1) : onDone();
	};

	return (
		<div className="card liar-card" style={{ "--liar-background": `url(${liarBackground})` }}>
			<h2>
				Найти ошибку ({i + 1}/{CARDS.length})
			</h2>
			<p>Перед вами метаданные документа. Одно из значений не соответствует заданным критериям — найдите это поле и нажмите на него, чтобы выявить несоответствие.</p>
			<div className="meta">
				{card.rows.map(([l, v]) => (
					<button
						key={l}
						className={
							"mrow" +
							(field === l ? (l === card.bad ? " correct" : " incorrect") : "")
						}
						onClick={() => clickRow(l)}
					>
						<span>{l}</span>
						<b>{v}</b>
					</button>
				))}
			</div>
			<div className="liar-footer">
				{msg && <p className={"msg " + (msg.ok ? "ok" : "bad") + (phase === "done" ? " liar-explanation" : "")}>{msg.text}</p>}
				{phase === "done" && (
					<button className="action-button" onClick={next}>
						{i + 1 < CARDS.length ? "Дальше" : "Подвести итоги"}
					</button>
				)}
			</div>
		</div>
	);
}

/* ---------- Игры 1–2 ---------- */
const DATA_CARDS = [
	["Текст договора", "data", "Это содержимое документа — сам текст, а не сведения о файле."],
	["Мелодия в аудиофайле", "data", "Звуковая запись — содержимое аудиофайла."],
	["Лицо на фотографии", "data", "Изображённый человек находится внутри содержания фотографии."],
	["Значения внутри таблицы", "data", "Значения — содержание ячеек таблицы."],
	["Текст приказа о каникулах", "data", "Текст приказа является информацией документа."],
	["Автор файла", "meta", "Автор описывает файл, а не его содержимое."],
	["Дата создания", "meta", "Это момент появления файла — характеристика файла."],
	["Размер файла в МБ", "meta", "Размер показывает, сколько места занимает файл."],
	["Формат файла (.mp3)", "meta", "Расширение сообщает технический формат файла."],
	["Теги и ключевые слова", "meta", "Теги описывают файл и помогают его искать."],
	["Название файла", "meta", "Имя — это ярлык файла, а не его содержимое."],
	["Уровень доступа", "meta", "Доступ определяет, кто может работать с файлом."],
];
const FILE_CARDS = [
	["Длительность", "mp3", "Длительность измеряет запись в аудиофайле."],
	["Номер дорожки", "mp3", "Номер дорожки относится к записи в аудиофайле."],
	["Исполнитель", "mp3", "Исполнитель относится к записи хора в mp3."],
	["Число листов: 4", "xlsx", "Листы — особенность структуры таблицы Excel."],
	["Версия Excel: 16", "xlsx", "Версия программы указана для файла таблицы."],
	["Дата создания", "both", "Дата создания может быть у любого файла."],
	["Размер файла", "both", "Размер есть у аудиозаписи и у таблицы."],
	["Автор файла", "both", "Автор может быть указан у обоих файлов."],
	["Уровень доступа", "both", "Правила доступа применяются к обоим файлам."],
];

function SortGame({ api, onDone, second = false }) {
	const [cards] = useState(() => shuffle(second ? FILE_CARDS : DATA_CARDS));
	const columns = second
		? [
				["mp3", "Только у Концерт.mp3"],
				["both", "У обоих файлов"],
				["xlsx", "Только у Бюджет.xlsx"],
			]
		: [["data", "Данные"], ["meta", "Метаданные"]];
	const [placed, setPlaced] = useState({});
	const [placementOrder, setPlacementOrder] = useState([]);
	const [dragOver, setDragOver] = useState(null);
	const [dragging, setDragging] = useState(null);
	const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
	const [selected, setSelected] = useState(null);
	const [checked, setChecked] = useState(false);
	const [validatedPlacement, setValidatedPlacement] = useState({});
	const activeDrag = useRef(null);
	const suppressClick = useRef(false);
	const getDropColumn = (x, y) =>
		Array.from(document.querySelectorAll("[data-drop-column]")).find((column) => {
			const bounds = column.getBoundingClientRect();
			return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
		});
	const assign = (index, column) => {
		if (
			!Number.isInteger(index) ||
			!cards[index] ||
			!columns.some(([key]) => key === column)
		)
			return;
		const nextPlaced = { ...placed, [index]: column };
		setPlaced(nextPlaced);
		setPlacementOrder((current) => [...current.filter((placedIndex) => placedIndex !== index), index]);
		setSelected(null);
	};
	const dragHandlers = (index) => ({
		onContextMenu: (event) => event.preventDefault(),
		onPointerDown: (event) => {
			if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
			if (event.currentTarget.setPointerCapture) {
				event.currentTarget.setPointerCapture(event.pointerId);
			}
			activeDrag.current = {
				index,
				pointerId: event.pointerId,
				startX: event.clientX,
				startY: event.clientY,
				moved: false,
			};
			setDragOffset({ x: 0, y: 0 });
			setDragging(index);
		},
		onPointerMove: (event) => {
			const drag = activeDrag.current;
			if (!drag || drag.pointerId !== event.pointerId) return;
			if (
				!drag.moved &&
				(event.clientX !== drag.startX || event.clientY !== drag.startY)
			) {
				drag.moved = true;
				setSelected(null);
			}
			if (drag.moved) {
				event.preventDefault();
				setDragOffset({ x: event.clientX - drag.startX, y: event.clientY - drag.startY });
				const target = getDropColumn(event.clientX, event.clientY);
				setDragOver(target?.dataset.dropColumn || null);
			}
		},
		onPointerUp: (event) => {
			const drag = activeDrag.current;
			if (!drag || drag.pointerId !== event.pointerId) return;
			if (drag.moved) {
				const target = getDropColumn(event.clientX, event.clientY);
				suppressClick.current = true;
				window.setTimeout(() => {
					suppressClick.current = false;
				}, 0);
				if (target) assign(drag.index, target.dataset.dropColumn);
			}
			activeDrag.current = null;
			setDragging(null);
			setDragOffset({ x: 0, y: 0 });
			setDragOver(null);
		},
		onPointerCancel: () => {
			activeDrag.current = null;
			setDragging(null);
			setDragOffset({ x: 0, y: 0 });
			setDragOver(null);
		},
		onLostPointerCapture: () => {
			activeDrag.current = null;
			setDragging(null);
			setDragOffset({ x: 0, y: 0 });
			setDragOver(null);
		},
	});
	const handleCardClick = (event, index) => {
		if (suppressClick.current) {
			suppressClick.current = false;
			event.preventDefault();
			event.stopPropagation();
			return;
		}
		setSelected(selected === index ? null : index);
	};
	const check = () => {
		const wrong = cards.filter((card, i) => placed[i] !== card[1]).length;
		setValidatedPlacement({ ...placed });
		setChecked(true);
		if (!wrong) {
			api.cheer();
		} else {
			for (let i = 0; i < wrong; i++) api.mistake();
		}
	};
	const complete = checked && cards.every((card, i) => validatedPlacement[i] === card[1]);
	return (
		<div className={"card wide sort-card" + (second ? " second-sort-card" : "")}>
			<h2>{second ? "2. Два файла: чьи метаданные?" : "1. Данные или метаданные?"}</h2>
			<p>
				{second
					? "Два файла на столе — «Концерт.mp3» (запись выступления хора) и «Бюджет.xlsx» (таблица расходов школы). Если характеристика есть у обоих, клади её в среднюю колонку."
					: "В современных цифровых документах есть данные и метаданные. Чтобы понимать разницу между ними и успешно выполнить задание, опирайтесь на правило: данные — это информация в документе, а метаданные — информация о документе."}
			</p>
			<p className="sort-instructions">
				Перетащи каждую карточку в подходящую колонку.
			</p>
			<div className="sort-palette">
				{cards.map(
					(card, i) =>
						placed[i] === undefined && (
							<Fragment key={card[0]}>
								<div className="sort-card-wrap">
									<button
									className={"sort-chip" + (dragging === i ? " is-dragging" : "")}
									{...dragHandlers(i)}
									style={dragging === i ? { "--drag-x": `${dragOffset.x}px`, "--drag-y": `${dragOffset.y}px` } : undefined}
									onClick={(event) => handleCardClick(event, i)}
								>
									{card[0]}
								</button>
									{selected === i && <div className="sort-hint">{card[2]}</div>}
								</div>
							</Fragment>
						),
				)}
			</div>
			<div className={"sort-columns columns-" + columns.length}>
				{columns.map(([key, title]) => (
					<div
						key={key}
						className={"sort-column" + (dragOver === key ? " drag-over" : "")}
						data-drop-column={key}
						onClick={() => {
							if (suppressClick.current) {
								suppressClick.current = false;
								return;
							}
							if (selected !== null) assign(selected, key);
						}}
					>
						<h3>{title}</h3>
						{placementOrder.map(
							(i) => {
								const card = cards[i];
								return placed[i] === key && (
									<div className="sort-card-wrap" key={card[0]}>
									<div
										onClick={(e) => {
											e.stopPropagation();
											handleCardClick(e, i);
										}}
										{...dragHandlers(i)}
										style={dragging === i ? { "--drag-x": `${dragOffset.x}px`, "--drag-y": `${dragOffset.y}px` } : undefined}
										className={
											"sorted-card" +
											(dragging === i ? " is-dragging" : "") +
											(checked && validatedPlacement[i] === card[1] ? " correct-card" : "") +
											(checked && validatedPlacement[i] !== card[1] ? " wrong-card" : "")
										}
										>
										<b>{card[0]}</b>
									</div>
									{selected === i && <div className="sort-hint">{card[2]}</div>}
									</div>
								);
							},
						)}
						{!cards.some((card, i) => placed[i] === key) && (
							<span className="sort-placeholder">Перетащи карточки сюда</span>
						)}
					</div>
				))}
			</div>
			{checked && !complete && (
				<p className="msg bad">
					Некоторые карточки лежат не в своей колонке. Перемести их и проверь снова.
				</p>
			)}
			{complete ? (
				<>
					<p className="msg ok">Всё верно! Каждая карточка объяснена.</p>
					<button className="action-button" onClick={onDone}>
						{second ? "Завершить игры" : "К следующей игре"}
					</button>
				</>
			) : (
				<button className="action-button" onClick={check} disabled={Object.keys(placed).length < cards.length}>
					Проверить
				</button>
			)}
		</div>
	);
}

/* ---------- Каркас ---------- */
export default function App() {
	const [stage, setStage] = useState(-1);
	const [showIntroImage, setShowIntroImage] = useState(false);
	const [showSummary, setShowSummary] = useState(false);
	const [mist, setMist] = useState([0, 0, 0, 0]);
	const [score, setScore] = useState(0);
	const [shake, setShake] = useState(false);
	const [burst, setBurst] = useState(0);
	const api = {
		mistake: () => {
			setMist((m) => m.map((x, i) => (i === stage ? x + 1 : x)));
			setShake(true);
			setTimeout(() => setShake(false), 450);
		},
		cheer: () => {
			setScore((current) => current + 10);
			setBurst((b) => b + 1);
		},
	};

	useEffect(() => {
		if (showSummary) setBurst((b) => b + 1);
	}, [showSummary]);

	useEffect(() => {
		if (!showIntroImage) return undefined;
		const closeOnEscape = (event) => {
			if (event.key === "Escape") setShowIntroImage(false);
		};
		window.addEventListener("keydown", closeOnEscape);
		return () => window.removeEventListener("keydown", closeOnEscape);
	}, [showIntroImage]);

	const mistakes = mist.reduce((a, b) => a + b, 0);
	const restart = () => {
		setShowSummary(false);
		setStage(-1);
		setMist([0, 0, 0, 0]);
		setScore(0);
	};
	const player = name;

	let body;
	if (stage === -1)
		body = (
			<div className="card">
				<h1>МЕТАДАННЫЕ</h1>
				<p className="sub">Эпоха цифровых возможностей. Там, где информация обретает порядок.</p>
				<p>В современном мире мы стремительно погружаемся в эпоху <b>глобальной цифровизации</b>. Чтобы уверенно работать с цифровыми документами, виртуозно ориентироваться в бескрайних массивах данных и наводить порядок в цифровом хаосе, необходимо знать <b>метаданные</b>.</p>
				<p><b>Метаданные</b> — это «<b>данные о данных</b>»: кто создал файл, когда, какого он размера, кому доступен. Именно они превращают разрозненные сведения в стройную систему, помогая мгновенно <b>искать, систематизировать и надежно сохранять</b> информацию.</p>
				<p>За каждое успешно выполненное задание начисляется 10 очков. Ошибки очки не отнимают: можно попробовать ещё раз. Максимум за все игры — 110 очков.</p>
				<div className="intro-image-wrap">
					<img
						className="intro-image"
						src={introImage}
						alt="Метаданные"
						role="button"
						tabIndex={0}
						onClick={() => setShowIntroImage(true)}
						onKeyDown={(event) => {
							if (event.key === "Enter" || event.key === " ") {
								event.preventDefault();
								setShowIntroImage(true);
							}
						}}
					/>
					<button
						className="intro-image-expand"
						type="button"
						aria-label="Увеличить изображение"
						title="Увеличить изображение"
						onClick={() => setShowIntroImage(true)}
					>
						<svg viewBox="0 0 24 24" aria-hidden="true">
							<path d="M8 4H4v4M4 4l6 6M16 4h4v4m0-4-6 6M4 16v4h4m-4 0 6-6m10 2v4h-4m4 0-6-6" />
						</svg>
					</button>
				</div>
				<button onClick={() => setStage(0)}>
					{T.startBtn}
				</button>
			</div>
		);
	else if (stage === 0)
		body = <SortGame key="data-or-metadata" api={api} onDone={() => setStage(1)} />;
	else if (stage === 1)
		body = <SortGame key="file-comparison" api={api} second onDone={() => setStage(2)} />;
	else if (stage === 2)
		body = (
			<Investigation api={api} onDone={() => setStage(3)} />
		);
	else if (stage === 3)
		body = <Liar api={api} onDone={() => setShowSummary(true)} />;

	const summary = showSummary && (
		<div className="summary-overlay" role="dialog" aria-modal="true" aria-label="Итоги игры">
			<div className="final-screen">
					<div className="card cert final-certificate">
						<div className="certtitle">{T.certTitle}</div>
						<p className="final-congratulations">
							{score <= 50
								? "Архивное дело пока не раскрыто до конца, но каждый хороший сыщик учится на уликах. Начни расследование ещё раз: теперь ты знаешь, на какие метаданные смотреть внимательнее!"
								: score <= 80
									? "Хорошая работа! Ты уже уверенно отличаешь данные от метаданных и находишь важные улики. Ещё одно расследование поможет довести навык архивиста до совершенства."
									: "Блестящее расследование! Ты мастерски читаешь метаданные, замечаешь несоответствия и находишь нужные документы. Архив может доверить тебе самые запутанные дела!"}
						</p>
						<h2>{player}</h2>
						<p className="score">{score} из {MAX_SCORE}</p>
						<p className="small-text">
							Ошибок: {mistakes}
						</p>
						<button className="action-button" onClick={restart}>Играть снова</button>
					</div>
			</div>
		</div>
	);

	return (
		<div className={"root stage" + (stage + 1) + (shake ? " shake" : "")}>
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
								Очков: {score}
							</span>
						</div>
					)}
				</div>
				{body}
			</div>
			{summary}
			{showIntroImage && (
				<div
					className="intro-image-overlay"
					role="dialog"
					aria-modal="true"
					aria-label="Увеличенное изображение метаданных"
					onClick={() => setShowIntroImage(false)}
				>
					<img
						className="intro-image-expanded"
						src={introImage}
						alt="Метаданные — увеличенное изображение"
						onClick={(event) => event.stopPropagation()}
					/>
				</div>
			)}
			<Confetti burst={burst} />
		</div>
	);
}
