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
}, w = {
	min: -100,
	max: 100,
	step: 1
}, T = {
	min: 0,
	max: 100,
	step: .1
}, E = {
	orton: {
		blur: C,
		brightness: w,
		saturation: w,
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
		centreX: T,
		centreY: T,
		mixAmount: C
	},
	spin: {
		angle: {
			min: 0,
			max: 20,
			step: .5
		},
		centreX: T,
		centreY: T,
		mixAmount: C
	}
}, D = {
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
function O(e, t) {
	return `${b[e]}.${t}`;
}
var k = (t) => e[t];
function ee() {
	return t.flatMap((e) => k(e).map((t) => O(e, t)));
}
function te(e, t, n) {
	return typeof e != "number" || !Number.isFinite(e) ? n : e < t.min ? t.min : e > t.max ? t.max : e;
}
function A(e, t) {
	let n = E[e], i = r[e];
	return Object.fromEntries(k(e).map((e) => [e, te(t(e), n[e], i[e])]));
}
function j(e, t) {
	return A(e, (n) => t[O(e, n)]);
}
function M(e, t) {
	return Object.fromEntries(k(e).map((n) => [O(e, n), t[n]]));
}
function ne(e) {
	return {
		...M("orton", e.orton),
		...M("gaussian", e.gaussian),
		...M("motion", e.motion),
		...M("zoom", e.zoom),
		...M("spin", e.spin)
	};
}
function re() {
	return ne(r);
}
var N = (e) => Math.round(Math.min(Math.max(e, 0), 1) * 1e3) / 10;
function P(e, t) {
	return {
		[O(e, "centreX")]: N(t.x),
		[O(e, "centreY")]: N(t.y)
	};
}
function F(e, t) {
	return u(e, A(e, (e) => t[e])) ? e === "orton" || e === "gaussian" ? g.develop.passes.atrousDrawCount(c(I(e, t)), 10) : 3 : 0;
}
function I(e, t) {
	return e === "orton" ? A("orton", (e) => t[e]).blur : A("gaussian", (e) => t[e]).radius;
}
function ie(e, t) {
	let n = F(e, t);
	return n === 0 ? 0 : e === "motion" ? m(l(A("motion", (e) => t[e]).travel)) : p(c(I(e, t)), n);
}
function L(e, t, n) {
	return j(e, n)[t];
}
//#endregion
//#region src/centre.tsx
var ae = (e, t) => `${e}% across · ${t}% down`, oe = "Put the centre on the photo: click where it goes, or drag its handle", se = {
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
	overlay: ge,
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
function fe(e, t) {
	let n = g.develop.useCanvasToolHeld(), r = z()((n) => n.target?.effect === e && n.target.scope.maskId === t);
	return n && r;
}
var pe = (e) => Math.min(Math.max(e, 0), 1);
function me() {
	let { params: e, sourceSize: t } = g.stores.useDevelopStore.getState();
	if (!(t.width > 0 && t.height > 0)) return null;
	let { region: n, inverse: r } = g.develop.geometry(e, t.width / t.height), i = n.x + n.width / 2, a = n.y + n.height / 2, o = r[6] * i + r[7] * a + r[8];
	return {
		x: (r[0] * i + r[1] * a + r[2]) / o,
		y: (r[3] * i + r[4] * a + r[5]) / o
	};
}
function he(e, t, n) {
	if (e !== "zoom" && e !== "spin") return {};
	let i = j(e, t);
	if (i.centreX !== r[e].centreX || i.centreY !== r[e].centreY || u(e, i) || !u(e, j(e, {
		...t,
		...n
	}))) return {};
	let a = me();
	return a ? P(e, a) : {};
}
function ge() {
	let e = g.develop.useDevelopOverlay();
	g.stores.useDevelopStore((e) => e.paramBag), g.stores.useDevelopStore((e) => e.params);
	let t = z()((e) => e.target), [, n] = h.useReducer((e) => e + 1, 0), r = h.useRef(null), i = h.useRef(null), a = g.i18n.useT(), { toScreen: o, toImage: s } = e;
	if (!o || !s || !t) return null;
	let { effect: c, scope: l } = t, u = j(c, l.getParams()), d = (e) => {
		if (!r.current) return null;
		let t = g.develop.framePoint(r.current, e.clientX, e.clientY);
		return s(t.x, t.y);
	}, f = (e) => {
		l.setParams(P(c, e)), n();
	}, p = (e, t) => {
		e.preventDefault(), e.stopPropagation(), e.currentTarget.setPointerCapture(e.pointerId), i.current = {
			...t,
			pointerId: e.pointerId
		}, n();
	}, m = (e) => {
		if (e.button !== 0) return;
		let t = d(e);
		!t || t.x < 0 || t.x > 1 || t.y < 0 || t.y > 1 || (f(t), p(e, {
			start: t,
			from: t,
			moved: !0
		}));
	}, _ = (e) => {
		if (e.button !== 0) return;
		let t = d(e);
		t && p(e, {
			start: t,
			from: {
				x: u.centreX / 100,
				y: u.centreY / 100
			},
			moved: !1
		});
	}, v = (e) => {
		let t = i.current;
		if (!t || t.pointerId !== e.pointerId || e.buttons === 0) return;
		let n = d(e);
		n && (t.moved || n.x !== t.start.x || n.y !== t.start.y) && (t.moved = !0, f({
			x: pe(t.from.x + n.x - t.start.x),
			y: pe(t.from.y + n.y - t.start.y)
		}));
	}, y = (e) => {
		let t = i.current;
		if (t && t.pointerId === e.pointerId) {
			if (e.currentTarget.hasPointerCapture(e.pointerId) && e.currentTarget.releasePointerCapture(e.pointerId), i.current = null, t.moved) {
				let e = j(c, l.getParams());
				l.commit(`${se[c]} centre`, { detail: ae(e.centreX, e.centreY) });
			}
			n();
		}
	}, b = {
		onPointerMove: v,
		onPointerUp: y,
		onPointerCancel: y,
		onLostPointerCapture: y
	}, { HandleDot: x } = g.develop;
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
		onPointerDown: m,
		...b
	}), /* @__PURE__ */ h.createElement("svg", {
		width: "100%",
		height: "100%",
		style: {
			position: "absolute",
			inset: 0,
			overflow: "visible",
			pointerEvents: "none"
		}
	}, /* @__PURE__ */ h.createElement(x, {
		"data-blurs-centre": "",
		at: o(u.centreX / 100, u.centreY / 100),
		hot: i.current !== null,
		title: a("Drag to move the centre"),
		onPointerDown: _,
		...b
	})));
}
//#endregion
//#region src/Panel.tsx
var _e = {
	orton: "Orton",
	gaussian: "Gaussian",
	motion: "Motion",
	zoom: "Zoom",
	spin: "Spin"
}, V = "How much of the blurred photo shows over the sharp one", ve = {
	orton: [
		["blur", "How soft the glowing copy is"],
		["brightness", "Brightens or darkens the glowing copy, up to two stops"],
		["saturation", "Strengthens or mutes the glowing copy's colour"],
		["mixAmount", "How much of the glowing copy lies over the photo. 0 is off."]
	],
	gaussian: [["radius", "How far the blur spreads. 0 is off."], ["mixAmount", V]],
	motion: [
		["travel", "How long the streaks are, up to a tenth of the photo's long edge. 0 is off."],
		["angle", "The streaks' direction, in degrees from level"],
		["mixAmount", V]
	],
	zoom: [["amount", "How far the streaks run out from the centre. 0 is off."], ["mixAmount", V]],
	spin: [["angle", "How far the photo turns around the centre, in degrees. 0 is off."], ["mixAmount", V]]
}, ye = t.map((e) => ({
	effect: e,
	title: _e[e],
	sliders: ve[e].map(([t, n]) => ({
		control: t,
		label: D[e][t],
		tip: n
	}))
})), be = [{
	value: "soft-light",
	label: n[0],
	title: "Glows in the light areas and deepens the dark ones, as the classic slide sandwich does"
}, {
	value: "screen",
	label: n[1],
	title: "Only ever lightens: a brighter, hazier glow"
}];
function xe(e, t) {
	return `${e} ${t.toLowerCase()}`;
}
var H = (e, t) => {
	let n = (String(t.step).split(".")[1] ?? "").length;
	return Number((Math.round((e - t.min) / t.step) * t.step + t.min).toFixed(n));
}, Se = (e, t) => E[e][t];
function U() {
	let { Slider: e } = g.components, { Button: t, Section: n, SegmentedControl: r, Stack: i } = g.ui, a = g.develop.useParamScope(), o = a.getParams(), s = g.i18n.useT(), c = {
		zoom: fe("zoom", a.maskId),
		spin: fe("spin", a.maskId)
	}, l = a.maskId, u = h.useRef(!1);
	h.useEffect(() => () => de(l), [l]);
	let d = (t, n) => {
		let r = Se(t.effect, n.control), i = `${b[t.effect]}.${n.control}`;
		return /* @__PURE__ */ h.createElement(e, {
			key: n.control,
			label: s(n.label),
			title: s(n.tip),
			value: H(L(t.effect, n.control, o), r),
			min: r.min,
			max: r.max,
			step: r.step,
			defaultValue: L(t.effect, n.control, {}),
			onChange: (e) => {
				let n = { [i]: e }, r = he(t.effect, a.getParams(), n);
				Object.keys(r).length > 0 && (u.current = !0), a.setParams({
					...n,
					...r
				});
			},
			onCommit: () => {
				let { effect: e } = t, i = xe(t.title, n.label), o = u.current;
				if (u.current = !1, !o || e !== "zoom" && e !== "spin") return a.commit(i);
				let s = j(e, a.getParams()), c = H(L(e, n.control, a.getParams()), r);
				a.commit(i, { detail: `${n.label} ${c} · Centre ${ae(s.centreX, s.centreY)}` });
			}
		});
	}, f = (e) => /* @__PURE__ */ h.createElement(t, {
		size: "sm",
		active: c[e],
		title: s(oe),
		onClick: () => c[e] ? B() : ue(e, a)
	}, s("Centre")), p = /* @__PURE__ */ h.createElement(r, {
		size: "sm",
		value: L("orton", "blend", o) > .5 ? "screen" : "soft-light",
		options: be.map((e) => ({
			...e,
			label: s(e.label),
			title: e.title && s(e.title)
		})),
		onChange: (e) => {
			a.setParams({ [O("orton", "blend")]: +(e === "screen") }), a.commit("Orton blend");
		}
	}), m = (e) => {
		let t = /* @__PURE__ */ h.createElement(i, { gap: 2 }, e.sliders.map((t) => d(e, t))), r = e.effect === "zoom" || e.effect === "spin" ? f(e.effect) : void 0;
		return /* @__PURE__ */ h.createElement(n, {
			key: e.effect,
			title: s(e.title),
			right: r
		}, e.effect === "orton" ? /* @__PURE__ */ h.createElement(i, { gap: 8 }, p, t) : t);
	}, _ = a.maskId === null ? { padding: 12 } : void 0;
	return /* @__PURE__ */ h.createElement(i, {
		gap: 8,
		style: _
	}, ye.map(m));
}
//#endregion
//#region src/glsl.ts
function Ce(e) {
	let t = e.toPrecision(10);
	if (/e/i.test(t)) {
		let [e, n] = t.split(/e/i);
		return `${e.includes(".") ? e : `${e}.0`}e${Number(n)}`;
	}
	return t.includes(".") ? t : `${t}.0`;
}
var W = Ce, we = `
float blursSigma(float size) { float t = size * 0.01; return ${W(i)} * t * t; }
float blursPhotoScale() {
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  return max(full.x, full.y) / max(res.x, res.y);
}
`, Te = (e) => `blursSigma(${e}) * blursPhotoScale()`, G = `exp2(${W(-Math.log2(16))} * (drawCount - drawIndex))`, K = `(float(i) - ${W(15 / 2)})`, q = "\n  float drawCount = float(uPassCount);\n  float drawIndex = float(uPassIndex);", Ee = `
{
  vec2 res = 1.0 / uTexel;
  float edge = max(res.x / uPassRect.z, res.y / uPassRect.w);${q}
  float spacing = travel * ${W(a / 100)} * edge * ${G};
  float a = radians(angle);
  vec2 stride = vec2(cos(a), -sin(a)) * spacing * uTexel;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    sum += readPrev(vUv + ${K} * stride);
  }
  c = sum * ${W(1 / 16)};
}
`, J = `
  vec2 res = 1.0 / uTexel;
  vec2 full = res / uPassRect.zw;
  vec2 centre = vec2(centreX, centreY) * 0.01 * full;
  vec2 offset = sourceUv(vUv) * full - centre;${q}`, Y = "readPrev((q / full - uPassRect.xy) / uPassRect.zw)", De = `
{${J}
  float spacing = amount * ${W(o / 100)} * ${G};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    vec2 q = centre + offset * exp(${K} * spacing);
    sum += ${Y};
  }
  c = sum * ${W(1 / 16)};
}
`, Oe = `
{${J}
  float spacing = radians(angle) * ${G};
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float t = ${K} * spacing;
    float co = cos(t);
    float si = sin(t);
    vec2 q = centre + vec2(offset.x * co - offset.y * si, offset.x * si + offset.y * co);
    sum += ${Y};
  }
  c = sum * ${W(1 / 16)};
}
`, ke = "\n{\n  if (mixAmount > 0.0 && draws > 0.5) {\n    lin = mix(lin, stageResult, mixAmount * 0.01);\n  }\n}\n", Ae = `
vec3 blursEncode(vec3 v) {
  vec3 a = abs(v);
  return sign(v) * mix(a * 12.92, 1.055 * pow(a, vec3(${W(1 / 2.4)})) - 0.055, step(vec3(0.0031308), a));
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
`, je = `
{
  if (mixAmount > 0.0 && draws > 0.5) {
    vec3 lifted = stageResult * exp2(brightness * ${W(2 / 100)});
    float Y = dot(lifted, vec3(${s.map(W).join(", ")}));
    vec3 b = blursEncode(vec3(Y) + (lifted - Y) * (1.0 + saturation * 0.01));
    vec3 a = blursEncode(lin);
    vec3 ac = clamp(a, 0.0, 1.0);
    vec3 bc = clamp(b, 0.0, 1.0);
    vec3 r = (blend > 0.5 ? blursScreen(ac, bc) : blursSoftLight(ac, bc)) + (a - ac);
    lin = blursDecode(mix(a, r, mixAmount * 0.01));
  }
}
`, X = (e) => e === "orton" || e === "gaussian" || e === "motion", Me = {
	orton: "Orton",
	gaussian: "Gaussian blur",
	motion: "Motion blur",
	zoom: "Zoom blur",
	spin: "Spin blur"
}, Ne = {
	orton: 68,
	gaussian: 26,
	motion: 27,
	zoom: 28,
	spin: 29
}, Pe = {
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
function Z(e, t) {
	let i = E[e][t], a = {
		key: t,
		glslType: "float",
		default: r[e][t],
		range: { ...i },
		label: D[e][t]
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
		sigma: Te(e),
		helpers: we,
		iterations: {
			key: x,
			max: 10
		},
		uniforms: t
	}),
	reach: Ie
});
function Re(e) {
	let t = Pe[e].map((t) => Z(e, t)), n = {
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
			glsl: Ee,
			...n,
			reach: Ie
		};
		case "zoom": return {
			glsl: De,
			...n
		};
		default: return {
			glsl: Oe,
			...n
		};
	}
}
var ze = .04;
function Be(e) {
	let t = X(e);
	return {
		id: b[e],
		name: Me[e],
		phase: "scene-linear",
		priority: Ne[e],
		reads: "current",
		glsl: e === "orton" ? je : ke,
		...e === "orton" ? { helpers: Ae } : {},
		uniforms: [
			...k(e).map((t) => Z(e, t)),
			Fe(x),
			...t ? [Fe(S)] : []
		],
		passes: [Re(e)],
		deriveUniforms: (t) => X(e) ? {
			[x]: F(e, t),
			[S]: ie(e, t)
		} : { [x]: F(e, t) },
		presetScope: "global",
		edgeResult: {
			as: "colour",
			fade: t ? S : ze
		},
		mask: { maskable: !0 },
		dormantWhen: { [x]: 0 },
		...t ? { windowSafe: !0 } : {}
	};
}
function Ve() {
	return t.map((e) => Be(e));
}
//#endregion
//#region src/index.tsx
var Q = null, $ = [];
function He(e) {
	_(e), ce(), Q = e;
	for (let t of Ve()) e.registerProcessingStage(t);
	e.registerPanel({
		id: y,
		title: "Blurs",
		component: U,
		defaultDock: {
			module: "develop",
			direction: "right",
			order: 10,
			width: 268
		},
		modules: ["develop"],
		onReset: () => {
			let t = e.stores.useDevelopStore.getState();
			t.setDynParams(re()), t.commitEdit("Blurs reset", { detail: "All settings" });
		},
		mask: {
			component: U,
			owns: ee()
		}
	}), $ = [e.stores.useDevelopStore.subscribe((e, t) => {
		e.photoId !== t.photoId && B();
	})];
}
function Ue() {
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
export { He as activate, Ue as deactivate };

//# sourceMappingURL=index.js.map