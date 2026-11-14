import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCodeEdits } from './applyCodeEdits.js';

const base = '<html>\n<body>\n<button>开始</button>\n<p>计时器</p>\n</body>\n</html>';
const patch = (edits) => JSON.stringify({ edits });

test('applies multiple edits against the same original code', () => {
  const result = applyCodeEdits(base, patch([
    { search: '<button>开始</button>', replace: '<button>暂停</button>' },
    { search: '<p>计时器</p>', replace: '<p>倒计时</p>' },
  ]));
  assert.equal(result, base.replace('开始', '暂停').replace('计时器', '倒计时'));
});

test('handles fenced JSON, insertions, deletions and literal replacement characters', () => {
  const output = `\`\`\`json\n${patch([
    { search: '<button>开始</button>', replace: '<button>$&</button><button>暂停</button>' },
    { search: '<p>计时器</p>\n', replace: '' },
  ])}\n\`\`\``;
  assert.equal(
    applyCodeEdits(base, output),
    base.replace('<button>开始</button>', () => '<button>$&</button><button>暂停</button>')
      .replace('<p>计时器</p>\n', ''),
  );
});

test('rejects invalid, missing, ambiguous, overlapping and unchanged edits', () => {
  assert.throws(() => applyCodeEdits(base, '{"edits":'), /JSON/);
  assert.throws(() => applyCodeEdits(base, patch([])), /1 到 100/);
  assert.throws(() => applyCodeEdits(base, patch([{ search: '不存在', replace: '新' }])), /未匹配/);
  assert.throws(() => applyCodeEdits(`${base}开始`, patch([{ search: '开始', replace: '暂停' }])), /匹配多处/);
  assert.throws(() => applyCodeEdits(base, patch([
    { search: '<button>开始</button>', replace: 'x' },
    { search: '开始', replace: 'y' },
  ])), /重叠/);
  assert.throws(() => applyCodeEdits(base, patch([{ search: '开始', replace: '开始' }])), /没有改变/);
  assert.equal(base.includes('<button>开始</button>'), true);
});
