export interface PrerequisiteNode {
  id: string;
  title: string;
  grade: string;
  summary: string;
  formula: string;
  miniCheck: {
    question: string;
    choices: string[];
    answer: string;
    explanation: string;
  };
}

export interface TopicPrerequisiteChain {
  subject: '数学Ⅰ' | '数学Ⅱ' | '数学B';
  chapter: number;
  keywords: string[];
  topicLabel: string;
  prerequisites: PrerequisiteNode[];
}

export const MATH_PREREQUISITE_CHAINS: TopicPrerequisiteChain[] = [
  // ===================== 数学Ⅰ =====================
  {
    subject: '数学Ⅰ',
    chapter: 1,
    keywords: ['多項式', '単項式', '展開', '乗法', '因数分解', 'たすき掛け'],
    topicLabel: '多項式の展開・因数分解',
    prerequisites: [
      {
        id: 'pre-m1-ch1-dist',
        title: '分配法則と同類項の整理',
        grade: '中学1〜2年',
        summary:
          'カッコの外の数を中のすべての項に掛けて展開し、文字の部分が同じ「同類項」どうしをまとめます。',
        formula: 'a(b + c) = ab + ac,  (a + b)(c + d) = ac + ad + bc + bd',
        miniCheck: {
          question: '3x(2x - 5) を展開したものはどれ？',
          choices: ['6x² - 15x', '6x² - 5', '5x² - 15x', '6x - 15'],
          answer: '6x² - 15x',
          explanation: '3x × 2x = 6x²、3x × (-5) = -15x より 6x² - 15x です。',
        },
      },
      {
        id: 'pre-m1-ch1-mul',
        title: '中学の乗法公式（和と差・2乗の展開）',
        grade: '中学3年',
        summary:
          '高校の3乗の公式やたすき掛け因数分解は、まず中3の4つの基本公式が反射的に使えることが土台になります。',
        formula: '(x + a)(x + b) = x² + (a+b)x + ab,  (a + b)(a - b) = a² - b²',
        miniCheck: {
          question: '(x - 4)² を展開したものはどれ？',
          choices: ['x² - 8x + 16', 'x² - 16', 'x² - 4x + 16', 'x² + 8x - 16'],
          answer: 'x² - 8x + 16',
          explanation:
            '(x - a)² = x² - 2ax + a² なので、x² - 2×4×x + 4² = x² - 8x + 16 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 1,
    keywords: ['実数', '平方根', '根号', '有理化', '絶対値'],
    topicLabel: '実数・平方根・絶対値',
    prerequisites: [
      {
        id: 'pre-m1-ch1-sqrt',
        title: '平方根の基本と a√b の変形',
        grade: '中学3年',
        summary:
          'ルートの中を素因数分解し、2乗になった数をルートの外に出します。足し算・引き算は√の中が同じときだけまとめられます。',
        formula: '√(a²b) = a√b (a > 0),  √a × √b = √(ab)',
        miniCheck: {
          question: '√18 + √8 を簡単にしたものはどれ？',
          choices: ['5√2', '√26', '6√2', '4√2'],
          answer: '5√2',
          explanation: '√18 = 3√2、√8 = 2√2 なので、3√2 + 2√2 = 5√2 です。',
        },
      },
      {
        id: 'pre-m1-ch1-abs',
        title: '数直線上の距離としての絶対値',
        grade: '中学1年',
        summary:
          '絶対値 |a| は「数直線上で原点0からの距離」です。中身がマイナスなら符号を反転してプラスにします。',
        formula: 'a ≧ 0 のとき |a| = a、 a < 0 のとき |a| = -a',
        miniCheck: {
          question: '|-7| + |3 - 5| の値はどれ？',
          choices: ['9', '5', '-9', '11'],
          answer: '9',
          explanation: '|-7| = 7、|3 - 5| = |-2| = 2 なので 7 + 2 = 9 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 1,
    keywords: ['不等式', '1次不等式', '連立不等式'],
    topicLabel: '1次不等式',
    prerequisites: [
      {
        id: 'pre-m1-ch1-ineq',
        title: '1次方程式の移項と、負の数を掛けるときのルール',
        grade: '中学1年',
        summary:
          '不等式の解き方は1次方程式と同じですが、「両辺に負の数を掛ける・割るときだけ不等号の向きが逆転する」のが最大のポイントです。',
        formula: '-ax > b (a > 0)  ⇒  x < -b/a （向きが逆転！）',
        miniCheck: {
          question: '不等式 -2x > 6 の解はどれ？',
          choices: ['x < -3', 'x > -3', 'x < 3', 'x > 3'],
          answer: 'x < -3',
          explanation:
            '両辺を負の数 -2 で割るので、不等号の向きが > から < に反転して x < -3 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 2,
    keywords: ['集合', '命題', '条件', '必要', '十分', '対偶', '背理法', '論証'],
    topicLabel: '集合と命題・必要十分条件',
    prerequisites: [
      {
        id: 'pre-m1-ch2-set',
        title: '倍数・約数と数直線での範囲表現',
        grade: '中学1年',
        summary:
          '集合の包含関係（A ⊂ B）や共通部分（∩）・和集合（∪）は、具体的な要素を書き出すか数直線に図示すると一目で分かります。',
        formula: '「かつ(∩)」= 重なる部分、「または(∪)」= 合わせた全体',
        miniCheck: {
          question: '1から10までの自然数のうち「偶数 かつ 3の倍数」はどれ？',
          choices: ['{6}', '{2, 3, 4, 6, 8, 9, 10}', '{3, 6, 9}', '{2, 4, 6, 8, 10}'],
          answer: '{6}',
          explanation: '偶数{2,4,6,8,10}と3の倍数{3,6,9}の両方に入るのは 6 のみです。',
        },
      },
      {
        id: 'pre-m1-ch2-proof',
        title: '「仮定 ⇒ 結論」と反例の見つけ方',
        grade: '中学2年',
        summary:
          '「p ならば q」が偽であることを示すには、p を満たすのに q を満たさない具体例（反例）を1つ見つければOKです。',
        formula: 'p ⇒ q が真 ⇔ P ⊂ Q （小さい集合 ⇒ 大きい集合）',
        miniCheck: {
          question: '命題「x² = 4 ならば x = 2 である」の反例はどれ？',
          choices: ['x = -2', 'x = 2', 'x = 4', 'x = 0'],
          answer: 'x = -2',
          explanation:
            'x = -2 は仮定 x² = 4 を満たしますが、結論 x = 2 を満たさないため反例になります。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 3,
    keywords: ['2次関数', '関数', 'グラフ', '頂点', '平方完成', '最大', '最小', '2次方程式', '判別式', '2次不等式'],
    topicLabel: '2次関数・平方完成・2次不等式',
    prerequisites: [
      {
        id: 'pre-m1-ch3-quad-mid',
        title: '中学の y = ax² のグラフと変域',
        grade: '中学3年',
        summary:
          'a > 0 なら下に凸（谷型）、a < 0 なら上に凸（山型）。変域に x = 0（頂点）を含むときは最大値または最小値が頂点になります。',
        formula: 'y = ax² のグラフを x軸方向に p、y軸方向に q 平行移動 ⇒ y = a(x - p)² + q',
        miniCheck: {
          question: 'y = x² で -2 ≦ x ≦ 3 のとき、y の最小値はどれ？',
          choices: ['0', '4', '9', '-2'],
          answer: '0',
          explanation:
            '変域に x = 0 が含まれるため、最小値は x = 0 のとき y = 0 になります。',
        },
      },
      {
        id: 'pre-m1-ch3-complete',
        title: '平方完成のもとになる「(x + a)² の展開の逆」',
        grade: '中学3年',
        summary:
          '平方完成は x の係数の「半分」を使って (x + 半分)² を作り、余分に出た (半分)² を引き算して調整します。',
        formula: 'x² + 2ax = (x + a)² - a²',
        miniCheck: {
          question: 'x² + 6x を平方完成したものはどれ？',
          choices: ['(x + 3)² - 9', '(x + 3)² + 9', '(x + 6)² - 36', '(x + 3)² - 3'],
          answer: '(x + 3)² - 9',
          explanation:
            '6 の半分は 3 なので (x + 3)² を作り、余分な 3² = 9 を引いて (x + 3)² - 9 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 4,
    keywords: ['三角比', 'sin', 'cos', 'tan', '正弦', '余弦', '図形', '計量', '面積'],
    topicLabel: '三角比・正弦定理・余弦定理',
    prerequisites: [
      {
        id: 'pre-m1-ch4-special-tri',
        title: '特別な直角三角形の辺の比（30°・60°・90° / 45°・45°・90°）',
        grade: '中学3年（三平方の定理）',
        summary:
          '三角比（sin, cos, tan）がわからないときの一番の原因はここ！2種類の三角定規の辺の比を頭の中で描ければ、30°・45°・60°の三角比は暗記不要で一瞬で出せます。',
        formula: '30°, 60°, 90° ⇒ 1 : 2 : √3（斜辺が2） / 45°, 45°, 90° ⇒ 1 : 1 : √2（斜辺が√2）',
        miniCheck: {
          question: '30°・60°・90° の直角三角形で、斜辺の長さが 6 のとき、30°の向かいの辺の長さは？',
          choices: ['3', '3√3', '3√2', '6√3'],
          answer: '3',
          explanation:
            '辺の比は 1 : 2 : √3 で斜辺が「2」、30°の向かいが「1」なので、6 ÷ 2 = 3 です。',
        },
      },
      {
        id: 'pre-m1-ch4-pythagoras',
        title: '三平方の定理（直角三角形の3辺の関係）',
        grade: '中学3年',
        summary:
          '直角をはさむ2辺の2乗の和は斜辺の2乗に等しい。sin²θ + cos²θ = 1 や余弦定理の土台となる最重要定理です。',
        formula: 'a² + b² = c² （c が斜辺）',
        miniCheck: {
          question: '直角をはさむ2辺が 3 と 4 の直角三角形の斜辺の長さは？',
          choices: ['5', '7', '√7', '6'],
          answer: '5',
          explanation: '3² + 4² = 9 + 16 = 25 = 5² より斜辺は 5 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅰ',
    chapter: 5,
    keywords: ['データ', '代表値', '平均', '中央値', '四分位', '箱ひげ', '分散', '標準偏差', '相関'],
    topicLabel: 'データの分析（四分位数・分散・相関）',
    prerequisites: [
      {
        id: 'pre-m1-ch5-median',
        title: '平均値・中央値（メジアン）・最頻値',
        grade: '中学1年',
        summary:
          '中央値や四分位数を求めるときは、必ず最初に「データを小さい順に並べ替える」のが鉄則です。',
        formula: '平均値 = 合計 ÷ 個数 / 中央値 = 小さい順に並べた真ん中の値',
        miniCheck: {
          question: 'データ [7, 2, 9, 4, 5] の中央値はどれ？',
          choices: ['5', '9', '5.4', '4'],
          answer: '5',
          explanation:
            '小さい順に並べると [2, 4, 5, 7, 9] なので、真ん中の 5 が中央値です。',
        },
      },
    ],
  },

  // ===================== 数学Ⅱ =====================
  {
    subject: '数学Ⅱ',
    chapter: 1,
    keywords: ['方程式', '式と証明', '二項定理', '除法', '分数式', '複素数', '剰余', '因数定理', '高次方程式', '恒等式', '相加', '相乗'],
    topicLabel: '方程式・式と証明（複素数・高次方程式・不等式の証明）',
    prerequisites: [
      {
        id: 'pre-m2-ch1-factor',
        title: '多項式の展開・因数分解と2次方程式の解の公式',
        grade: '数学Ⅰ・中学3年',
        summary:
          '高次方程式や複素数の解は、まず「2次方程式の解の公式」と「判別式 D = b² - 4ac」を自在に使えることが前提になります。',
        formula: 'x = (-b ± √(b² - 4ac)) / 2a、  D = b² - 4ac',
        miniCheck: {
          question: '2次方程式 x² - 4x + 5 = 0 の判別式 D = b² - 4ac の値は？',
          choices: ['-4', '4', '36', '16'],
          answer: '-4',
          explanation:
            '(-4)² - 4×1×5 = 16 - 20 = -4。D < 0 なので数学Ⅱでは虚数単位 i を使って解を表します。',
        },
      },
      {
        id: 'pre-m2-ch1-div',
        title: '整数の割り算「割られる数 = 割る数 × 商 + 余り」',
        grade: '小学校〜中学基礎',
        summary:
          '多項式の割り算や剰余の定理 P(α) = 余り は、数の割り算 A = BQ + R とまったく同じ仕組みです。',
        formula: 'P(x) = (x - α)Q(x) + R  ⇒  x = α を代入すると P(α) = R',
        miniCheck: {
          question: '多項式 P(x) = x² + 3x + 1 を x - 1 で割った余り P(1) は？',
          choices: ['5', '1', '-1', '3'],
          answer: '5',
          explanation: '剰余の定理より x = 1 を代入すると 1² + 3(1) + 1 = 5 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅱ',
    chapter: 2,
    keywords: ['図形と方程式', '直線', '円', '軌跡', '領域', '内分', '外分', '距離', '接線'],
    topicLabel: '図形と方程式（点と直線・円・軌跡と領域）',
    prerequisites: [
      {
        id: 'pre-m2-ch2-line',
        title: '1次関数のグラフと傾き・切片',
        grade: '中学2年',
        summary:
          '直線の方程式・平行条件（傾きが等しい）・垂直条件（傾きの積が -1）は、中学の y = mx + n の理解が土台です。',
        formula: '2点を通る傾き m = (y₂ - y₁) / (x₂ - x₁)、 垂直 ⇔ m₁m₂ = -1',
        miniCheck: {
          question: '直線 y = 2x + 3 に平行で、点 (0, -1) を通る直線はどれ？',
          choices: ['y = 2x - 1', 'y = -2x - 1', 'y = (1/2)x - 1', 'y = 2x + 1'],
          answer: 'y = 2x - 1',
          explanation: '平行なので傾きは同じ 2、切片が -1 より y = 2x - 1 です。',
        },
      },
      {
        id: 'pre-m2-ch2-dist',
        title: '三平方の定理から導く「2点間の距離」と「円の方程式」',
        grade: '中学3年',
        summary:
          '座標平面の2点間の距離や円 (x-a)² + (y-b)² = r² は、実はそのまま三平方の定理（横² + 縦² = 斜辺²）の式です！',
        formula: '距離 = √((x₂ - x₁)² + (y₂ - y₁)²)、  円: (x - a)² + (y - b)² = r²',
        miniCheck: {
          question: '原点 (0, 0) と点 (3, 4) の距離はいくら？',
          choices: ['5', '7', '√7', '25'],
          answer: '5',
          explanation: '√(3² + 4²) = √25 = 5 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅱ',
    chapter: 3,
    keywords: ['三角関数', '弧度法', 'ラジアン', '加法定理', '倍角', '合成', 'sin', 'cos', 'tan'],
    topicLabel: '三角関数（弧度法・グラフ・加法定理・合成）',
    prerequisites: [
      {
        id: 'pre-m2-ch3-trig1',
        title: '数学Ⅰの三角比（単位円と 0°〜180° の sin, cos, tan）',
        grade: '数学Ⅰ（第4章）',
        summary:
          '三角関数は、数学Ⅰの三角比を 360° 以上や負の角へ拡張したものです。単位円上で「x座標 = cosθ、y座標 = sinθ」と見るのがカギ！',
        formula: 'sin²θ + cos²θ = 1,  tanθ = sinθ / cosθ',
        miniCheck: {
          question: 'cos 120° の値はどれ？',
          choices: ['-1/2', '1/2', '-√3/2', '√3/2'],
          answer: '-1/2',
          explanation: '120° は第2象限なので x座標（cos）は負になり、-cos 60° = -1/2 です。',
        },
      },
      {
        id: 'pre-m2-ch3-special-tri',
        title: '特別な直角三角形の辺の比（1 : 2 : √3 と 1 : 1 : √2）',
        grade: '中学3年（三平方の定理）',
        summary:
          '三角比・三角関数の値（π/6, π/4, π/3 など）で詰まったら、まず中学の2種類の三角定規の辺の比に戻りましょう！',
        formula: '30°(π/6)・60°(π/3) ⇒ 1 : 2 : √3 / 45°(π/4) ⇒ 1 : 1 : √2',
        miniCheck: {
          question: '45°・45°・90° の直角三角形で、等しい2辺が 1 のとき、斜辺の長さは？',
          choices: ['√2', '2', '√3', '1/2'],
          answer: '√2',
          explanation: '三平方の定理 1² + 1² = 2 より、斜辺は √2（辺の比 1 : 1 : √2）です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅱ',
    chapter: 4,
    keywords: ['指数', '対数', 'log', '累乗根', '常用対数'],
    topicLabel: '指数関数・対数関数',
    prerequisites: [
      {
        id: 'pre-m2-ch4-exp',
        title: '中学の指数法則（掛け算は足し算、累乗は掛け算）',
        grade: '中学1〜2年',
        summary:
          '指数が 0 や負の数、分数（a^(1/2) = √a）に拡張されても、中学で習った指数法則はそのまま成り立ちます。',
        formula: 'aᵐ × aⁿ = aᵐ⁺ⁿ,  (aᵐ)ⁿ = aᵐⁿ,  a⁰ = 1,  a⁻ⁿ = 1/aⁿ',
        miniCheck: {
          question: '2³ × 2² の値はどれ？',
          choices: ['32（= 2⁵）', '64（= 2⁶）', '16（= 2⁴）', '12'],
          answer: '32（= 2⁵）',
          explanation: '指数を足して 2^(3+2) = 2⁵ = 32 です。',
        },
      },
      {
        id: 'pre-m2-ch4-log-def',
        title: '対数 log は「何乗したらその数になるか」の言い換え',
        grade: '数学Ⅱ 基礎',
        summary:
          'log₂ 8 = 3 は「2 を何乗したら 8 になるか？ ⇒ 3乗！」という意味。指数と対数の書き換えがすべての出発点です。',
        formula: 'aᵖ = M  ⇔  p = logₐ M',
        miniCheck: {
          question: 'log₃ 9 の値はいくら？',
          choices: ['2', '3', '1/2', '81'],
          answer: '2',
          explanation: '3² = 9 なので「3を2乗すると9」より log₃ 9 = 2 です。',
        },
      },
    ],
  },
  {
    subject: '数学Ⅱ',
    chapter: 5,
    keywords: ['微分', '積分', '導関数', '接線', '極大', '極小', '増減表', '定積分', '不定積分', '面積'],
    topicLabel: '微分法と積分法（導関数・増減表・面積）',
    prerequisites: [
      {
        id: 'pre-m2-ch5-rate',
        title: '変化の割合（平均変化率）と直線の傾き',
        grade: '中学2〜3年',
        summary:
          '微分係数 f\'(a) は、中学で学んだ「変化の割合 = (yの増加量)/(xの増加量)」の幅を極限まで 0 に近づけた“瞬間の傾き（接線の傾き）”です。',
        formula: '変化の割合 = (f(b) - f(a)) / (b - a)、  (xⁿ)\' = n·xⁿ⁻¹',
        miniCheck: {
          question: 'y = x² で x が 1 から 3 まで増加するときの変化の割合は？',
          choices: ['4', '8', '2', '3'],
          answer: '4',
          explanation: '(3² - 1²) / (3 - 1) = (9 - 1) / 2 = 4 です。',
        },
      },
      {
        id: 'pre-m2-ch5-quad',
        title: '2次方程式の解法と 2次関数の符号判定',
        grade: '数学Ⅰ（第3章）',
        summary:
          '3次関数の増減表を作るときは、微分した f\'(x) = 0（2次方程式）を解いて符号（＋／−）を調べます。',
        formula: 'f\'(x) > 0 で増加 ↗、 f\'(x) < 0 で減少 ↘',
        miniCheck: {
          question: 'f(x) = x³ - 3x の導関数 f\'(x) はどれ？',
          choices: ['3x² - 3', '3x² - 3x', 'x² - 3', '3x - 3'],
          answer: '3x² - 3',
          explanation: '(x³)\' = 3x²、(-3x)\' = -3 より f\'(x) = 3x² - 3 です。',
        },
      },
    ],
  },
  // ===================== 数学B =====================
  {
    subject: '数学B',
    chapter: 1,
    keywords: [
      '数列',
      '等差',
      '等比',
      'シグマ',
      'Σ',
      '階差',
      '漸化式',
      '数学的帰納法',
      '群数列',
    ],
    topicLabel: '数列（等差・等比・Σ・漸化式・数学的帰納法）',
    prerequisites: [
      {
        id: 'pre-mb-ch1-linear',
        title: '1次関数・指数法則と規則性の式化',
        grade: '中学2年〜数学Ⅱ',
        summary:
          '等差数列は「1次関数（公差＝傾き）」、等比数列は「指数（公比の累乗）」と同じ構造です。初項と公差・公比を n に代入して検算するクセをつけよう。',
        formula: '等差: aₙ = a + (n-1)d ／ 等比: aₙ = a·rⁿ⁻¹',
        miniCheck: {
          question: '初項 3、公差 4 の等差数列の第 5 項は？',
          choices: ['19', '23', '15', '20'],
          answer: '19',
          explanation: 'a₅ = 3 + (5 - 1)×4 = 3 + 16 = 19 です。',
        },
      },
      {
        id: 'pre-mb-ch1-sigma',
        title: '展開・因数分解と和の記号 Σ の基本公式',
        grade: '中学3年〜数学Ⅰ',
        summary:
          'Σ計算の仕上げでは通分と因数分解（共通因数 n(n+1) でくくる）がカギになります。展開しきらずに共通因数でくくると計算ミスが激減します。',
        formula: 'Σk = n(n+1)/2、  Σk² = n(n+1)(2n+1)/6',
        miniCheck: {
          question: '1 + 2 + 3 + … + 10 の和は？',
          choices: ['55', '50', '45', '60'],
          answer: '55',
          explanation: 'n(n+1)/2 = 10×11/2 = 55 です。',
        },
      },
    ],
  },
  {
    subject: '数学B',
    chapter: 2,
    keywords: [
      '統計',
      '確率分布',
      '確率変数',
      '期待値',
      '分散',
      '標準偏差',
      '二項分布',
      '正規分布',
      '標本',
      '母平均',
      '推定',
      '信頼区間',
      '仮説検定',
    ],
    topicLabel: '統計的な推測（確率分布・正規分布・推定・仮説検定）',
    prerequisites: [
      {
        id: 'pre-mb-ch2-data',
        title: '平均値・分散・標準偏差の意味（数学Ⅰ データの分析）',
        grade: '数学Ⅰ（第5章）',
        summary:
          '確率変数の期待値 E(X) は「重み付き平均」、分散 V(X) は「平均からの散らばりの2乗平均」、標準偏差 σ(X) は分散の正の平方根です。',
        formula: 'V(X) = E(X²) - {E(X)}²、  σ(X) = √V(X)',
        miniCheck: {
          question: '分散 V(X) = 9 のとき、標準偏差 σ(X) はいくつ？',
          choices: ['3', '81', '4.5', '9'],
          answer: '3',
          explanation: '標準偏差 σ(X) = √V(X) = √9 = 3 です。',
        },
      },
      {
        id: 'pre-mb-ch2-prob',
        title: '反復試行の確率（数学A 確率）と正規分布の標準化',
        grade: '数学A・数学B 基礎',
        summary:
          '二項分布 B(n, p) は反復試行の確率そのものです。正規分布 N(m, σ²) は Z = (X - m)/σ で標準正規分布 N(0, 1) に変換して表を読み取ります。',
        formula: 'B(n,p): E(X)=np, V(X)=npq ／ 標準化: Z = (X - m) / σ',
        miniCheck: {
          question: '二項分布 B(100, 1/5) に従う確率変数 X の期待値 E(X) は？',
          choices: ['20', '16', '25', '80'],
          answer: '20',
          explanation: 'E(X) = np = 100 × (1/5) = 20 です。',
        },
      },
    ],
  },
];

/**
 * Find the most relevant prerequisite chain for a given subject, chapter, and topic string.
 */
export function findPrerequisitesForTopic(
  chapter: number,
  topicText: string,
  subject: '数学Ⅰ' | '数学Ⅱ' | '数学B' = '数学Ⅰ'
): TopicPrerequisiteChain {
  const lower = (topicText || '').toLowerCase();
  const sameSubjectAndChapter = MATH_PREREQUISITE_CHAINS.filter(
    (c) => c.subject === subject && c.chapter === chapter
  );
  for (const chain of sameSubjectAndChapter) {
    if (chain.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      return chain;
    }
  }
  const sameSubject = MATH_PREREQUISITE_CHAINS.filter(
    (c) => c.subject === subject
  );
  for (const chain of sameSubject) {
    if (chain.keywords.some((kw) => lower.includes(kw.toLowerCase()))) {
      return chain;
    }
  }
  return (
    sameSubjectAndChapter[0] ??
    sameSubject[0] ??
    MATH_PREREQUISITE_CHAINS[0]
  );
}
