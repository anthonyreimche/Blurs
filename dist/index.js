//#region src/model.ts
var e = {
	orton: [
		"blur",
		"brightness",
		"saturation",
		"mixAmount",
		"blend"
	],
	gaussian: ["radius", "mixAmount"],
	motion: [
		"travel",
		"angle",
		"mixAmount"
	],
	zoom: [
		"amount",
		"centreX",
		"centreY",
		"mixAmount"
	],
	spin: [
		"angle",
		"centreX",
		"centreY",
		"mixAmount"
	]
}, t = [
	"orton",
	"gaussian",
	"motion",
	"zoom",
	"spin"
], n = ["Soft light", "Screen"], r = {
	orton: {
		blur: 40,
		brightness: 25,
		saturation: 20,
		mixAmount: 0,
		blend: 0
	},
	gaussian: {
		radius: 0,
		mixAmount: 100
	},
	motion: {
		travel: 0,
		angle: 0,
		mixAmount: 100
	},
	zoom: {
		amount: 0,
		centreX: 50,
		centreY: 50,
		mixAmount: 100
	},
	spin: {
		angle: 0,
		centreX: 50,
		centreY: 50,
		mixAmount: 100
	}
}, i = .05, a = .1, o = .5, s = [
	.2126,
	.7152,
	.0722
];
function c(e) {
	let t = e / 100;
	return i * t * t;
}
function l(e) {
	return a * e / 100;
}
function u(e, t) {
	let n = t;
	if (n.mixAmount <= 0) return !1;
	switch (e) {
		case "orton": return !0;
		case "gaussian": return n.radius > 0;
		case "motion": return n.travel > 0;
		case "zoom": return n.amount > 0;
		case "spin": return n.angle > 0;
	}
	return !1;
}
function d(e, t) {
	return e / Math.sqrt((4 ** t - 1) / 3);
}
function f(e, t, n) {
	let r = e / 16 ** (n - t);
	return Array.from({ length: 16 }, (e, t) => (t - 15 / 2) * r);
}
function p(e, t) {
	return 2 * d(e, t) * (2 ** t - 1);
}
function m(e) {
	let t = 0;
	for (let n = 0; n < 3; n++) t += Math.max(...f(e, n, 3));
	return t;
}
//#endregion
//#region src/rt.ts
var h, g;
function _(e) {
	g = e, h = e.react;
}
//#endregion
//#region src/params.ts
var v = "blurs", y = `${v}.panel`, b = {
	orton: `${v}.orton`,
	gaussian: `${v}.gaussian`,
	motion: `${v}.motion`,
	zoom: `${v}.zoom`,
	spin: `${v}.spin`
}, x = "draws", S = "reach", C = {
	min: 0,
	max: 100,
	step: 1
}, ee = {
	min: -100,
	max: 100,
	step: 1
}, w = {
	min: 0,
	max: 100,
	step: .1
}, T = {
	orton: {
		blur: C,
		brightness: ee,
		saturation: ee,
		mixAmount: C,
		blend: {
			min: 0,
			max: 1,
			step: 1
		}
	},
	gaussian: {
		radius: C,
		mixAmount: C
	},
	motion: {
		travel: C,
		angle: {
			min: -90,
			max: 90,
			step: 1
		},
		mixAmount: C
	},
	zoom: {
		amount: C,
		centreX: w,
		centreY: w,
		mixAmount: C
	},
	spin: {
		angle: {
			min: 0,
			max: 20,
			step: .5
		},
		centreX: w,
		centreY: w,
		mixAmount: C
	}
}, E = {
	orton: {
		blur: "Blur",
		brightness: "Brightness",
		saturation: "Saturation",
		mixAmount: "Mix",
		blend: "Blend"
	},
	gaussian: {
		radius: "Radius",
		mixAmount: "Mix"
	},
	motion: {
		travel: "Distance",
		angle: "Angle",
		mixAmount: "Mix"
	},
	zoom: {
		amount: "Amount",
		centreX: "Centre X",
		centreY: "Centre Y",
		mixAmount: "Mix"
	},
	spin: {
		angle: "Angle",
		centreX: "Centre X",
		centreY: "Centre Y",
		mixAmount: "Mix"
	}
};
function D(e, t) {
	return `${b[e]}.${t}`;
}
var O = (t) => e[t];
function te() {
	return t.flatMap((e) => O(e).map((t) => D(e, t)));
}
function ne(e, t, n) {
	return typeof e != "number" || !Number.isFinite(e) ? n : e < t.min ? t.min : e > t.max ? t.max : e;
}
function k(e, t) {
	let n = T[e], i = r[e];
	return Object.fromEntries(O(e).map((e) => [e, ne(t(e), n[e], i[e])]));
}
function A(e, t) {
	return k(e, (n) => t[D(e, n)]);
}
function j(e, t) {
	return Object.fromEntries(O(e).map((n) => [D(e, n), t[n]]));
}
function re(e) {
	return {
		...j("orton", e.orton),
		...j("gaussian", e.gaussian),
		...j("motion", e.motion),
		...j("zoom", e.zoom),
		...j("spin", e.spin)
	};
}
function ie() {
	return re(r);
}
var M = (e) => Math.round(Math.min(Math.max(e, 0), 1) * 1e3) / 10;
function N(e, t) {
	return {
		[D(e, "centreX")]: M(t.x),
		[D(e, "centreY")]: M(t.y)
	};
}
function P(e, t) {
	return u(e, k(e, (e) => t[e])) ? e === "orton" || e === "gaussian" ? g.develop.passes.atrousDrawCount(c(F(e, t)), 10) : 3 : 0;
}
function F(e, t) {
	return e === "orton" ? k("orton", (e) => t[e]).blur : k("gaussian", (e) => t[e]).radius;
}
function ae(e, t) {
	let n = P(e, t);
	return n === 0 ? 0 : e === "motion" ? m(l(k("motion", (e) => t[e]).travel)) : p(c(F(e, t)), n);
}
function I(e, t, n) {
	return A(e, n)[t];
}
//#endregion
//#region src/centre.tsx
var L = (e, t) => `${e}% across · ${t}% down`, oe = "Put the centre on the photo: click where it goes, or drag its handle", se = {
	zoom: "Zoom",
	spin: "Spin"
}, R = null;
function ce() {
	R = g.stores.create()((e) => ({
		target: null,
		setTarget: (t) => e({ target: t })
	}));
}
function z() {
	if (!R) throw Error("Blurs' centre tool is used before activate()");
	return R;
}
var le = {
	overlay: me,
	zoomable: !0,
	onEscape: () => z().getState().setTarget(null)
};
function ue(e, t) {
	z().getState().setTarget({
		effect: e,
		scope: t
	}), g.develop.setCanvasTool(le);
}
function B() {
	z().getState().target && (z().getState().setTarget(null), g.develop.setCanvasTool(null));
}
function de(e) {
	z().getState().target?.scope.maskId === e && B();
}
function V(e, t) {
	let n = g.develop.useCanvasToolHeld(), r = z()((n) => n.target?.effect === e && n.target.scope.maskId === t);
	return n && r;
}
var H = (e) => Math.min(Math.max(e, 0), 1);
function fe() {
	let { params: e, sourceSize: t } = g.stores.useDevelopStore.getState();
	if (!(t.width > 0 && t.height > 0)) return null;
	let { region: n, inverse: r } = g.develop.geometry(e, t.width / t.height), i = n.x + n.width / 2, a = n.y + n.height / 2, o = r[6] * i + r[7] * a + r[8];
	return {
		x: (r[0] * i + r[1] * a + r[2]) / o,
		y: (r[3] * i + r[4] * a + r[5]) / o
	};
}
function pe(e, t, n) {
	if (e !== "zoom" && e !== "spin") return {};
	let i = A(e, t);
	if (i.centreX !== r[e].centreX || i.centreY !== r[e].centreY || u(e, i) || !u(e, A(e, {
		...t,
		...n
	}))) return {};
	let a = fe();
	return a ? N(e, a) : {};
}
function me() {
	let e = g.develop.useDevelopOverlay();
	g.stores.useDevelopStore((e) => e.paramBag), g.stores.useDevelopStore((e) => e.params);
	let t = z()((e) => e.target), [, n] = h.useReducer((e) => e + 1, 0), r = h.useRef(null), i = h.useRef(null), { toScreen: a, toImage: o } = e;
	if (!a || !o || !t) return null;
	let { effect: s, scope: c } = t, l = A(s, c.getParams()), u = (e) => {
		if (!r.current) return null;
		let t = g.develop.framePoint(r.current, e.clientX, e.clientY);
		return o(t.x, t.y);
	}, d = (e) => {
		c.setParams(N(s, e)), n();
	}, f = (e, t) => {
		e.preventDefault(), e.stopPropagation(), e.currentTarget.setPointerCapture(e.pointerId), i.current = {
			...t,
			pointerId: e.pointerId
		}, n();
	}, p = (e) => {
		if (e.button !== 0) return;
		let t = u(e);
		!t || t.x < 0 || t.x > 1 || t.y < 0 || t.y > 1 || (d(t), f(e, {
			start: t,
			from: t,
			moved: !0
		}));
	}, m = (e) => {
		if (e.button !== 0) return;
		let t = u(e);
		t && f(e, {
			start: t,
			from: {
				x: l.centreX / 100,
				y: l.centreY / 100
			},
			moved: !1
		});
	}, _ = (e) => {
		let t = i.current;
		if (!t || t.pointerId !== e.pointerId || e.buttons === 0) return;
		let n = u(e);
		n && (t.moved || n.x !== t.start.x || n.y !== t.start.y) && (t.moved = !0, d({
			x: H(t.from.x + n.x - t.start.x),
			y: H(t.from.y + n.y - t.start.y)
		}));
	}, v = (e) => {
		let t = i.current;
		if (t && t.pointerId === e.pointerId) {
			if (e.currentTarget.hasPointerCapture(e.pointerId) && e.currentTarget.releasePointerCapture(e.pointerId), i.current = null, t.moved) {
				let e = A(s, c.getParams());
				c.commit(`${se[s]} centre`, { detail: L(e.centreX, e.centreY) });
			}
			n();
		}
	}, y = {
		onPointerMove: _,
		onPointerUp: v,
		onPointerCancel: v,
		onLostPointerCapture: v
	}, { HandleDot: b } = g.develop;
	return /* @__PURE__ */ h.createElement("div", {
		ref: r,
		style: {
			position: "absolute",
			inset: 0,
			overflow: "hidden"
		}
	}, /* @__PURE__ */ h.createElement("div", {
		"data-blurs-surface": "",
		style: {
			position: "absolute",
			inset: 0,
			cursor: g.cursors.resolve("crosshair"),
			touchAction: "none"
		},
		onPointerDown: p,
		...y
	}), /* @__PURE__ */ h.createElement("svg", {
		width: "100%",
		height: "100%",
		style: {
			position: "absolute",
			inset: 0,
			overflow: "visible",
			pointerEvents: "none"
		}
	}, /* @__PURE__ */ h.createElement(b, {
		"data-blurs-centre": "",
		at: a(l.centreX / 100, l.centreY / 100),
		hot: i.current !== null,
		title: "Drag to move the centre",
		onPointerDown: m,
		...y
	})));
}
//#endregion
//#region src/Panel.tsx
var he = {
	orton: "Orton",
	gaussian: "Gaussian",
	motion: "Motion",
	zoom: "Zoom",
	spin: "Spin"
}, U = "How much of the blurred photo shows over the sharp one", ge = {
	orton: [
		["blur", "How soft the glowing copy is"],
		["brightness", "Brightens or darkens the glowing copy, up to two stops"],
		["saturation", "Strengthens or mutes the glowing copy's colour"],
		["mixAmount", "How much of the glowing copy lies over the photo. 0 is off."]
	],
	gaussian: [["radius", "How far the blur spreads. 0 is off."], ["mixAmount", U]],
	motion: [
		["travel", "How long the streaks are, up to a tenth of the photo's long edge. 0 is off."],
		["angle", "The streaks' direction, in degrees from level"],
		["mixAmount", U]
	],
	zoom: [["amount", "How far the streaks run out from the centre. 0 is off."], ["mixAmount", U]],
	spin: [["angle", "How far the photo turns around the centre, in degrees. 0 is off."], ["mixAmount", U]]
}, _e = t.map((e) => ({
	effect: e,
	title: he[e],
	sliders: ge[e].map(([t, n]) => ({
		control: t,
		label: E[e][t],
		tip: n
	}))
})), ve = [{
	value: "soft-light",
	label: n[0],
	title: "Glows in the light areas and deepens the dark ones, as the classic slide sandwich does"
}, {
	value: "screen",
	label: n[1],
	title: "Only ever lightens: a brighter, hazier glow"
}];
function ye(e, t) {
	return `${e} ${t.toLowerCase()}`;
}
var W = (e, t) => {
	let n = (String(t.step).split(".")[1] ?? "").length;
	return Number((Math.round((e - t.min) / t.step) * t.step + t.min).toFixed(n));
}, be = (e, t) => T[e][t];
function G() {
	let { Slider: e } = g.components, { Button: t, Section: n, SegmentedControl: r, Stack: i } = g.ui, a = g.develop.useParamScope(), o = a.getParams(), s = {
		zoom: V("zoom", a.maskId),
		spin: V("spin", a.maskId)
	}, c = a.maskId, l = h.useRef(!1);
	h.useEffect(() => () => de(c), [c]);
	let u = (t, n) => {
		let r = be(t.effect, n.control), i = `${b[t.effect]}.${n.control}`;
		return /* @__PURE__ */ h.createElement(e, {
			key: n.control,
			label: n.label,
			title: n.tip,
			value: W(I(t.effect, n.control, o), r),
			min: r.min,
			max: r.max,
			step: r.step,
			defaultValue: I(t.effect, n.control, {}),
			onChange: (e) => {
				let n = { [i]: e }, r = pe(t.effect, a.getParams(), n);
				Object.keys(r).length > 0 && (l.current = !0), a.setParams({
					...n,
					...r
				});
			},
			onCommit: () => {
				let { effect: e } = t, i = ye(t.title, n.label), o = l.current;
				if (l.current = !1, !o || e !== "zoom" && e !== "spin") return a.commit(i);
				let s = A(e, a.getParams()), c = W(I(e, n.control, a.getParams()), r);
				a.commit(i, { detail: `${n.label} ${c} · Centre ${L(s.centreX, s.centreY)}` });
			}
		});
	}, d = (e) => /* @__PURE__ */ h.createElement(t, {
		size: "sm",
		active: s[e],
		title: oe,
		onClick: () => s[e] ? B() : ue(e, a)
	}, "Centre"), f = /* @__PURE__ */ h.createElement(r, {
		size: "sm",
		value: I("orton", "blend", o) > .5 ? "screen" : "soft-light",
		options: [...ve],
		onChange: (e) => {
			a.setParams({ [D("orton", "blend")]: +(e === "screen") }), a.commit("Orton blend");
		}
	}), p = (e) => {
		let t = /* @__PURE__ */ h.createElement(i, { gap: 2 }, e.sliders.map((t) => u(e, t))), r = e.effect === "zoom" || e.effect === "spin" ? d(e.effect) : void 0;
		return /* @__PURE__ */ h.createElement(n, {
			key: e.effect,
			title: e.title,
			right: r
		}, e.effect === "orton" ? /* @__PURE__ */ h.createElement(i, { gap: 8 }, f, t) : t);
	}, m = a.maskId === null ? { padding: 12 } : void 0;
	return /* @__PURE__ */ h.createElement(i, {
		gap: 8,
		style: m
	}, _e.map(p));
}
//#endregion
//#region src/glsl.ts
function xe(e) {
	let t = e.toPrecision(10);
	if (/e/i.test(t)) {
		let [e, n] = t.split(/e/i);
		return `${e.includes(".") ? e : `${e}.0`}e${Number(n)}`;
	}
	return t.includes(".") ? t : `${t}.0`;
}
var K = xe, Se = `
float blursSigma(float size) { float t = size * 0.01; return ${K(i)} * t * t; }
float blursPhotoScale() {
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  return max(full.x, full.y) / max(res.x, res.y);
}
`, Ce = (e) => `blursSigma(${e}) * blursPhotoScale()`, q = `exp2(${K(-Math.log2(16))} * (drawCount - drawIndex))`, J = `(float(i) - ${K(15 / 2)})`, Y = "\n  float drawCount = float(uPassCount);\n  float drawIndex = float(uPassIndex);", we = `
{
  vec2 res = 1.0 / uTexel;
  float edge = max(res.x / uPassRect.z, res.y / uPassRect.w);${Y}
  float spacing = travel * ${K(a / 100)} * edge * ${q};
  float a = radians(angle);
  vec2 stride = vec2(cos(a), -sin(a)) * spacing * uTexel;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    sum += readPrev(vUv + ${J} * stride);
  }
  c = sum * ${K(1 / 16)};
}
`, X = `
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  vec2 centre = vec2(centreX, centreY) * 0.01 * full;
  vec2 offset = sourceUv(vUv) * full - centre;${Y}`, Z = "readPrev((q / full - uPassRect.xy) / uPassRect.zw)", Te = `
{${X}
  float spacing = amount * ${K(o / 100)} * ${q};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    vec2 q = centre + offset * exp(${J} * spacing);
    sum += ${Z};
  }
  c = sum * ${K(1 / 16)};
}
`, Ee = `
{${X}
  float spacing = radians(angle) * ${q};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float t = ${J} * spacing;
    float co = cos(t);
    float si = sin(t);
    vec2 q = centre + vec2(offset.x * co - offset.y * si, offset.x * si + offset.y * co);
    sum += ${Z};
  }
  c = sum * ${K(1 / 16)};
}
`, De = "\n{\n  if (mixAmount > 0.0 && draws > 0.5) {\n    lin = mix(lin, stageResult, mixAmount * 0.01);\n  }\n}\n", Oe = `
vec3 blursEncode(vec3 v) {
  vec3 a = abs(v);
  return sign(v) * mix(a * 12.92, 1.055 * pow(a, vec3(${K(1 / 2.4)})) - 0.055, step(vec3(0.0031308), a));
}
vec3 blursDecode(vec3 v) {
  vec3 a = abs(v);
  return sign(v) * mix(a / 12.92, pow((a + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), a));
}
vec3 blursScreen(vec3 a, vec3 b) { return a + b - a * b; }
vec3 blursSoftLight(vec3 a, vec3 b) {
  vec3 d = mix(sqrt(a), ((16.0 * a - 12.0) * a + 4.0) * a, step(a, vec3(0.25)));
  vec3 lo = a - (1.0 - 2.0 * b) * a * (1.0 - a);
  vec3 hi = a + (2.0 * b - 1.0) * (d - a);
  return mix(hi, lo, step(b, vec3(0.5)));
}
`, ke = `
{
  if (mixAmount > 0.0 && draws > 0.5) {
    vec3 lifted = stageResult * exp2(brightness * ${K(2 / 100)});
    float Y = dot(lifted, vec3(${s.map(K).join(", ")}));
    vec3 b = blursEncode(vec3(Y) + (lifted - Y) * (1.0 + saturation * 0.01));
    vec3 a = blursEncode(lin);
    vec3 ac = clamp(a, 0.0, 1.0);
    vec3 bc = clamp(b, 0.0, 1.0);
    vec3 r = (blend > 0.5 ? blursScreen(ac, bc) : blursSoftLight(ac, bc)) + (a - ac);
    lin = blursDecode(mix(a, r, mixAmount * 0.01));
  }
}
`, Ae = (e) => e === "orton" || e === "gaussian" || e === "motion", je = {
	orton: "Orton",
	gaussian: "Gaussian blur",
	motion: "Motion blur",
	zoom: "Zoom blur",
	spin: "Spin blur"
}, Me = {
	orton: 68,
	gaussian: 26,
	motion: 27,
	zoom: 28,
	spin: 29
}, Ne = {
	orton: ["blur"],
	gaussian: ["radius"],
	motion: ["travel", "angle"],
	zoom: [
		"amount",
		"centreX",
		"centreY"
	],
	spin: [
		"angle",
		"centreX",
		"centreY"
	]
};
function Pe(e, t) {
	let i = T[e][t], a = {
		key: t,
		glslType: "float",
		default: r[e][t],
		range: { ...i },
		label: E[e][t]
	};
	return e === "orton" && t === "blend" ? {
		...a,
		display: { options: [...n] }
	} : a;
}
var Fe = (e) => ({
	key: e,
	glslType: "float",
	default: 0,
	derived: !0
}), Ie = {
	key: S,
	unit: "longEdge"
}, Le = (e, t) => ({
	...g.develop.passes.atrousCascade({
		sigma: Ce(e),
		helpers: Se,
		iterations: {
			key: x,
			max: 10
		},
		uniforms: t
	}),
	reach: Ie
});
function Re(e) {
	let t = Ne[e].map((t) => Pe(e, t)), n = {
		iterations: {
			key: x,
			max: 3
		},
		uniforms: t
	};
	switch (e) {
		case "orton": return Le("blur", t);
		case "gaussian": return Le("radius", t);
		case "motion": return {
			glsl: we,
			...n,
			reach: Ie
		};
		case "zoom": return {
			glsl: Te,
			...n
		};
		default: return {
			glsl: Ee,
			...n
		};
	}
}
function ze(e) {
	let t = Ae(e);
	return {
		id: b[e],
		name: je[e],
		phase: "scene-linear",
		priority: Me[e],
		reads: "current",
		glsl: e === "orton" ? ke : De,
		...e === "orton" ? { helpers: Oe } : {},
		uniforms: [
			...O(e).map((t) => Pe(e, t)),
			Fe(x),
			...t ? [Fe(S)] : []
		],
		passes: [Re(e)],
		deriveUniforms: (t) => Ae(e) ? {
			[x]: P(e, t),
			[S]: ae(e, t)
		} : { [x]: P(e, t) },
		presetScope: "global",
		mask: { maskable: !0 },
		dormantWhen: { [x]: 0 },
		...t ? { windowSafe: !0 } : {}
	};
}
function Be() {
	return t.map((e) => ze(e));
}
//#endregion
//#region src/index.tsx
var Q = null, $ = [];
function Ve(e) {
	_(e), ce(), Q = e;
	for (let t of Be()) e.registerProcessingStage(t);
	e.registerPanel({
		id: y,
		title: "Blurs",
		component: G,
		defaultDock: {
			module: "develop",
			direction: "right",
			order: 10,
			width: 268
		},
		modules: ["develop"],
		onReset: () => {
			let t = e.stores.useDevelopStore.getState();
			t.setDynParams(ie()), t.commitEdit("Blurs reset", { detail: "All settings" });
		},
		mask: {
			component: G,
			owns: te()
		}
	}), $ = [e.stores.useDevelopStore.subscribe((e, t) => {
		e.photoId !== t.photoId && B();
	})];
}
function He() {
	let e = Q;
	if (e) {
		Q = null;
		try {
			for (let e of $) e();
			$ = [], e.develop.setCanvasTool(null);
			for (let t of Object.values(b)) e.unregisterProcessingStage(t);
		} catch (e) {
			console.warn("[blurs] deactivate failed:", e);
		}
	}
}
//#endregion
export { Ve as activate, He as deactivate };

//# sourceMappingURL=index.js.map