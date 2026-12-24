// Data for the maths keyboard and the equation editor (no browser code here, so tests can use it).
//
// Symbol keyboard keys: K(label, insert, options) / M(label, latex, exprVersion)
//   insert: text to insert; '¦' marks where the cursor goes; math keys are LaTeX
//   options.expr: what to insert in an expression ("y =") box (null = not available there)
// Equation editor palettes: P(latex template) – '#0' = the current selection, '#?' = an empty box to fill in.

const K = (label, ins, o = {}) => ({ label, ins, ...o });
const M = (label, ins, expr) => ({ label, ins, math: true, expr });
/** A whole formula (labels only) and a heading in the Formulae tab. */
const F = (name, latex) => ({ label: name, ins: latex, math: true, expr: null, cls: 'fm', title: latex });
const H = (title) => ({ label: title, act: 'heading' });

export const TABS = {
  '123': [
    K('x', 'x', { cls: 'it' }), K('y', 'y', { cls: 'it' }), M('x²', '^{2}', '^2'), M('xⁿ', '^{¦}', '^(¦)'), K('7', '7'), K('8', '8'), K('9', '9'), K('÷', '÷', { expr: '/' }), K('⌫', null, { act: 'back', cls: 'fn' }),
    K('(', '('), K(')', ')'), M('√', '\\sqrt{¦}', 'sqrt(¦)'), M('ⁿ√', '\\sqrt[3]{¦}', 'cbrt(¦)'), K('4', '4'), K('5', '5'), K('6', '6'), K('×', '×', { expr: '*' }), K('←', null, { act: 'left', cls: 'fn' }),
    M('<span class="frac"><i>a</i><i>b</i></span>', '\\frac{¦}{}', '(¦)/()'), M('x₁', '_{¦}', null), K('|x|', '|¦|', { expr: 'abs(¦)' }), K('π', 'π', { expr: 'pi' }), K('1', '1'), K('2', '2'), K('3', '3'), K('−', '−', { expr: '-' }), K('→', null, { act: 'right', cls: 'fn' }),
    K('°', '°', { expr: null }), K('%', '%', { expr: null }), K('<', '<'), K('>', '>'), K('0', '0'), K('.', '.'), K('=', '=', { expr: null }), K('+', '+'), K('Clear', null, { act: 'clear', cls: 'fn' }),
  ],
  'f(x)': [
    M('sin', '\\sin ', 'sin(¦)'), M('cos', '\\cos ', 'cos(¦)'), M('tan', '\\tan ', 'tan(¦)'), M('sin⁻¹', '\\sin^{-1} ', 'asin(¦)'), M('cos⁻¹', '\\cos^{-1} ', 'acos(¦)'), M('tan⁻¹', '\\tan^{-1} ', 'atan(¦)'),
    M('ln', '\\ln ', 'ln(¦)'), M('log', '\\log ', 'log(¦)'), M('eˣ', 'e^{¦}', 'e^(¦)'), M('f(x)', 'f(x)', null), M('g(x)', 'g(x)', null), M('f⁻¹(x)', 'f^{-1}(x)', null),
    M('dy/dx', '\\frac{dy}{dx}', null), M('∫', '\\int_{¦}^{} ', null), M('Σ', '\\sum_{¦}^{} ', null), M('lim', '\\lim_{x \\to ¦} ', null), M('x̄', '\\bar{¦}', null), M('ŷ', '\\hat{¦}', null),
    M('<b>a</b>', '\\mathbf{¦}', null), M('AB→', '\\overrightarrow{¦}', null), M('<span class="frac col"><i>a</i><i>b</i></span>', '\\binom{¦}{}', null), M('nCr', '{}^{n}C_{¦}', null), M('n!', '!', '!'), K('⌫', null, { act: 'back', cls: 'fn' }),
  ],
  'αβγ': ['α', 'β', 'γ', 'δ', 'ε', 'θ', 'λ', 'μ', 'π', 'ρ', 'σ', 'τ', 'φ', 'ω', 'Δ', 'Σ', 'Φ', 'Ω', 'ξ'].map((g) => K(g, g, { expr: g === 'π' ? 'pi' : null, cls: 'it' })).concat([K('⌫', null, { act: 'back', cls: 'fn' })]),
  'Symbols': ['°', '′', '″', '±', '≈', '≠', '≤', '≥', '≡', '∝', '∞', '∠', '△', '∥', '⊥', '∈', '∉', '⊂', '∪', '∩', '∅', '→', '⇒', '⇔', '∴', '∵', '✓', '½', '¼', '¾']
    .map((g) => K(g, g, { expr: null })).concat([K('⌫', null, { act: 'back', cls: 'fn' })]),
  Formulae: [
    H('GCSE – number, algebra and graphs'),
    F('Quadratic formula', 'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'), F('Straight line', 'y = mx + c'), F('Gradient', 'm = \\frac{y_2 - y_1}{x_2 - x_1}'),
    F('Circle (centre O)', 'x^2 + y^2 = r^2'), F('nth term', 'a + (n - 1)d'), F('Compound interest', 'A = P\\left(1 + \\frac{r}{100}\\right)^n'),
    F('Speed', 's = \\frac{d}{t}'), F('Density', '\\rho = \\frac{m}{V}'), F('Pressure', 'P = \\frac{F}{A}'),
    F('P(A or B)', 'P(A \\cup B) = P(A) + P(B) - P(A \\cap B)'), F('P(A and B)', 'P(A \\cap B) = P(A) \\times P(B \\mid A)'),
    H('GCSE – shape and space'),
    F('Pythagoras', 'a^2 + b^2 = c^2'), F('sin (SOH)', '\\sin\\theta = \\frac{\\text{opp}}{\\text{hyp}}'), F('cos (CAH)', '\\cos\\theta = \\frac{\\text{adj}}{\\text{hyp}}'),
    F('tan (TOA)', '\\tan\\theta = \\frac{\\text{opp}}{\\text{adj}}'), F('Sine rule', '\\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C}'),
    F('Cosine rule', 'a^2 = b^2 + c^2 - 2bc\\cos A'), F('Area of triangle', 'A = \\frac{1}{2}ab\\sin C'), F('Triangle (base × height)', 'A = \\frac{1}{2}bh'),
    F('Trapezium', 'A = \\frac{1}{2}(a + b)h'), F('Area of circle', 'A = \\pi r^2'), F('Circumference', 'C = 2\\pi r'),
    F('Arc length', 'l = \\frac{\\theta}{360} \\times 2\\pi r'), F('Area of sector', 'A = \\frac{\\theta}{360} \\times \\pi r^2'),
    F('Volume of prism', 'V = Al'), F('Volume of cylinder', 'V = \\pi r^2 h'), F('Volume of cone', 'V = \\frac{1}{3}\\pi r^2 h'),
    F('Volume of pyramid', 'V = \\frac{1}{3}Ah'), F('Volume of sphere', 'V = \\frac{4}{3}\\pi r^3'), F('Surface area of sphere', 'A = 4\\pi r^2'),
    F('Curved surface of cone', 'A = \\pi r l'),
    H('A-Level – pure'),
    F('Arithmetic series', 'S_n = \\frac{n}{2}\\left(2a + (n - 1)d\\right)'), F('Geometric nth term', 'u_n = ar^{n-1}'),
    F('Geometric series', 'S_n = \\frac{a(1 - r^n)}{1 - r}'), F('Sum to infinity', 'S_\\infty = \\frac{a}{1 - r}'),
    F('Binomial expansion', '(a + b)^n = \\sum_{r=0}^{n} \\binom{n}{r} a^{n-r} b^r'), F('Differentiate xⁿ', '\\frac{d}{dx}\\left(x^n\\right) = nx^{n-1}'),
    F('Integrate xⁿ', '\\int x^n \\, dx = \\frac{x^{n+1}}{n+1} + c'), F('Product rule', '\\frac{dy}{dx} = u\\frac{dv}{dx} + v\\frac{du}{dx}'),
    F('Quotient rule', '\\frac{dy}{dx} = \\frac{v\\frac{du}{dx} - u\\frac{dv}{dx}}{v^2}'), F('Chain rule', '\\frac{dy}{dx} = \\frac{dy}{du} \\times \\frac{du}{dx}'),
    F('Log laws', '\\log_a xy = \\log_a x + \\log_a y'), F('Trig identity', '\\sin^2\\theta + \\cos^2\\theta = 1'),
    F('tan identity', '\\tan\\theta = \\frac{\\sin\\theta}{\\cos\\theta}'), F('Double angle (sin)', '\\sin 2A = 2\\sin A\\cos A'),
    F('Double angle (cos)', '\\cos 2A = \\cos^2 A - \\sin^2 A'), F('Arc length (radians)', 's = r\\theta'), F('Sector (radians)', 'A = \\frac{1}{2}r^2\\theta'),
    F('Trapezium rule', '\\int_a^b y \\, dx \\approx \\frac{1}{2}h\\left(y_0 + 2(y_1 + \\dots + y_{n-1}) + y_n\\right)'),
    H('A-Level – statistics and mechanics'),
    F('Mean (grouped)', '\\bar{x} = \\frac{\\sum fx}{\\sum f}'), F('Variance', '\\sigma^2 = \\frac{\\sum x^2}{n} - \\bar{x}^2'),
    F('Binomial P(X = r)', 'P(X = r) = \\binom{n}{r} p^r (1 - p)^{n-r}'), F('Standard normal', 'Z = \\frac{X - \\mu}{\\sigma}'),
    F('v = u + at', 'v = u + at'), F('s = ut + ½at²', 's = ut + \\frac{1}{2}at^2'), F('v² = u² + 2as', 'v^2 = u^2 + 2as'),
    F('s = ½(u + v)t', 's = \\frac{1}{2}(u + v)t'), F("Newton's 2nd law", 'F = ma'), F('Weight', 'W = mg'), F('Friction', 'F \\leq \\mu R'),
  ],
};

/** One equation-editor button. tpl: MathLive template ('#0' selection, '#?' empty box); label: optional text instead of a preview. */
const P = (tpl, title, label) => ({ tpl, title: title || '', label });
const sym = (list) => list.map(([tex, title]) => P(tex, title));

export const PALETTES = {
  Structures: [
    P('\\frac{#0}{#?}', 'Fraction'), P('#@^{#?}', 'Power (superscript)'), P('#@_{#?}', 'Subscript'), P('#@_{#?}^{#?}', 'Subscript and power'),
    P('\\sqrt{#0}', 'Square root'), P('\\sqrt[#?]{#0}', 'nth root'), P('\\left(#0\\right)', 'Brackets'), P('\\left|#0\\right|', 'Modulus'),
    P('\\overline{#0}', 'Bar over (e.g. a line segment)'), P('\\overrightarrow{#0}', 'Vector arrow'), P('\\mathbf{#0}', 'Bold (vectors)'), P('\\underline{#0}', 'Underline (vectors)'),
    P('\\hat{#0}', 'Hat'), P('\\bar{#0}', 'Bar (mean)'), P('\\dot{#0}', 'Dot (recurring decimal / derivative)'), P('\\tilde{#0}', 'Tilde'),
    P('\\binom{#?}{#?}', 'Binomial coefficient'), P('{}^{#?}C_{#?}', 'nCr'), P('{}^{#?}P_{#?}', 'nPr'), P('#@!', 'Factorial'),
    P('\\begin{pmatrix}#?\\\\#?\\end{pmatrix}', 'Column vector'), P('\\begin{cases}#? & #?\\\\#? & #?\\end{cases}', 'Cases (piecewise)'),
    P('\\overset{#?}{#0}', 'Something over'), P('\\underset{#?}{#0}', 'Something under'), P('\\text{#?}', 'Ordinary text', 'Text'), P('#@^{\\circ}', 'Degrees'),
  ],
  Brackets: [
    P('\\left(#0\\right)', 'Round brackets'), P('\\left[#0\\right]', 'Square brackets'), P('\\left\\{#0\\right\\}', 'Curly brackets'), P('\\left|#0\\right|', 'Modulus'),
    P('\\left\\|#0\\right\\|', 'Norm / magnitude'), P('\\left\\langle #0\\right\\rangle', 'Angle brackets'), P('\\left\\lfloor #0\\right\\rfloor', 'Floor'), P('\\left\\lceil #0\\right\\rceil', 'Ceiling'),
    P('\\left(#0\\right.', 'Left bracket only'), P('\\left.#0\\right)', 'Right bracket only'), P('\\left\\{#0\\right.', 'Left curly only'), P('\\left.#0\\right|_{#?}^{#?}', 'Evaluate between limits'),
  ],
  Greek: sym([['\\alpha'], ['\\beta'], ['\\gamma'], ['\\delta'], ['\\epsilon'], ['\\varepsilon'], ['\\zeta'], ['\\eta'], ['\\theta'], ['\\vartheta'], ['\\iota'], ['\\kappa'],
    ['\\lambda'], ['\\mu'], ['\\nu'], ['\\xi'], ['\\pi'], ['\\rho'], ['\\sigma'], ['\\tau'], ['\\upsilon'], ['\\phi'], ['\\varphi'], ['\\chi'], ['\\psi'], ['\\omega'],
    ['\\Gamma'], ['\\Delta'], ['\\Theta'], ['\\Lambda'], ['\\Xi'], ['\\Pi'], ['\\Sigma'], ['\\Upsilon'], ['\\Phi'], ['\\Psi'], ['\\Omega']]),
  Relations: sym([['=', 'Equals'], ['\\neq', 'Not equal'], ['\\approx', 'Approximately'], ['\\equiv', 'Identical to'], ['\\cong', 'Congruent'], ['\\sim', 'Similar'],
    ['\\simeq', 'Asymptotically equal'], ['\\propto', 'Proportional to'], ['<'], ['>'], ['\\leq', 'Less than or equal'], ['\\geq', 'Greater than or equal'],
    ['\\leqslant'], ['\\geqslant'], ['\\ll', 'Much less than'], ['\\gg', 'Much greater than'], ['\\nless'], ['\\ngtr'], ['\\parallel', 'Parallel'], ['\\perp', 'Perpendicular'],
    ['\\coloneqq', 'Defined as'], ['\\triangleq', 'Defined as'], ['\\doteq'], ['\\asymp'], ['\\prec'], ['\\succ'], ['\\mid', 'Divides / given'], ['\\nmid', 'Does not divide']]),
  Operators: sym([['+'], ['-'], ['\\pm', 'Plus or minus'], ['\\mp', 'Minus or plus'], ['\\times', 'Times'], ['\\div', 'Divide'], ['\\cdot', 'Dot'], ['\\circ', 'Composition'],
    ['\\ast'], ['\\star'], ['\\oplus'], ['\\otimes'], ['\\setminus'], ['/'], ['!'], ["'", 'Prime'], ["''", 'Double prime'], ['\\%'], ['^{\\circ}', 'Degrees'],
    ['\\ldots', 'Dots'], ['\\cdots', 'Centred dots'], ['\\vdots'], ['\\ddots'], ['\\infty', 'Infinity'], [':', 'Ratio'], ['\\therefore', 'Therefore'], ['\\because', 'Because']]),
  Arrows: sym([['\\rightarrow'], ['\\leftarrow'], ['\\leftrightarrow'], ['\\Rightarrow', 'Implies'], ['\\Leftarrow', 'Implied by'], ['\\Leftrightarrow', 'If and only if'],
    ['\\uparrow'], ['\\downarrow'], ['\\updownarrow'], ['\\mapsto', 'Maps to'], ['\\longrightarrow'], ['\\Longrightarrow'], ['\\rightleftharpoons', 'Equilibrium'],
    ['\\nearrow'], ['\\searrow'], ['\\nwarrow'], ['\\swarrow'], ['\\to', 'Tends to']]).concat([P('\\xrightarrow{#?}', 'Arrow with text'), P('\\xleftarrow{#?}', 'Arrow with text')]),
  'Sets & logic': sym([['\\in', 'Element of'], ['\\notin', 'Not an element of'], ['\\ni'], ['\\subset', 'Subset'], ['\\subseteq'], ['\\supset'], ['\\supseteq'], ['\\not\\subset'],
    ['\\cup', 'Union'], ['\\cap', 'Intersection'], ['\\emptyset', 'Empty set'], ['\\varnothing', 'Empty set'], ['\\xi', 'Universal set'], ["A'", 'Complement'],
    ['\\mathbb{N}', 'Natural numbers'], ['\\mathbb{Z}', 'Integers'], ['\\mathbb{Q}', 'Rationals'], ['\\mathbb{R}', 'Real numbers'], ['\\mathbb{C}', 'Complex numbers'],
    ['\\forall', 'For all'], ['\\exists', 'There exists'], ['\\nexists'], ['\\neg', 'Not'], ['\\land', 'And'], ['\\lor', 'Or'], ['\\top'], ['\\bot']])
    .concat([P('\\left\\{#0\\right\\}', 'Set'), P('\\left\\{#? : #?\\right\\}', 'Set builder'), P('n\\left(#0\\right)', 'Number of elements')]),
  Calculus: [
    P('\\frac{d}{dx}', 'd/dx'), P('\\frac{dy}{dx}', 'dy/dx'), P('\\frac{d^{2}y}{dx^{2}}', 'Second derivative'), P('\\frac{d#?}{d#?}', 'Derivative'), P('\\frac{\\partial #?}{\\partial #?}', 'Partial derivative'),
    P("f'(x)", 'f dash'), P("f''(x)", 'f double dash'), P('\\int #0\\,dx', 'Integral'), P('\\int_{#?}^{#?} #0\\,dx', 'Definite integral'), P('\\iint #0', 'Double integral'),
    P('\\oint #0', 'Contour integral'), P('\\sum_{#?}^{#?} #0', 'Sum'), P('\\sum_{r=1}^{n} #0', 'Sum r = 1 to n'), P('\\prod_{#?}^{#?} #0', 'Product'), P('\\lim_{#? \\to #?} #0', 'Limit'),
    P('\\lim_{x \\to \\infty} #0', 'Limit as x → ∞'), P('\\delta x', 'Small change'), P('\\nabla'), P('\\infty'), P('\\partial'),
    P('e^{#?}', 'e to the power'), P('\\ln #0', 'ln'), P('\\log #0', 'log'), P('\\log_{#?} #0', 'log base'),
    P('\\sin #0', 'sin'), P('\\cos #0', 'cos'), P('\\tan #0', 'tan'), P('\\sin^{-1} #0', 'inverse sin'), P('\\cos^{-1} #0', 'inverse cos'), P('\\tan^{-1} #0', 'inverse tan'),
    P('\\sec #0', 'sec'), P('\\operatorname{cosec} #0', 'cosec'), P('\\cot #0', 'cot'), P('\\sin^{2} #0', 'sin squared'), P('\\arcsin #0', 'arcsin'),
  ],
  Geometry: [
    P('^{\\circ}', 'Degrees'), P('\\angle #0', 'Angle'), P('\\angle #?#?#?', 'Angle ABC'), P('\\widehat{#0}', 'Angle (hat over)'), P('\\triangle #0', 'Triangle'),
    P('\\parallel', 'Parallel'), P('\\perp', 'Perpendicular'), P('\\cong', 'Congruent'), P('\\sim', 'Similar'), P('\\overline{#0}', 'Line segment'),
    P('\\overrightarrow{#0}', 'Vector AB'), P('\\overleftrightarrow{#0}', 'Line AB'), P('\\stackrel{\\frown}{#0}', 'Arc'), P('\\pi'), P('\\square', 'Square'), P(':', 'Ratio'),
  ],
};

/** Text templates (inserted as text, not as an equation). */
export const TEXT_TEMPLATES = [
  { name: 'Diagram NOT accurately drawn', label: 'Diagram \\textbf{NOT}\naccurately drawn' },
  { name: 'Not to scale', label: '\\textbf{Not to scale}' },
];
