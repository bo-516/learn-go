import { useEffect, useMemo, useRef } from "react";
import learnData from "../data/learn.json";
import type { Lesson } from "../types";
import { CodeBlock, Markdown } from "../components/Markdown";
import { CodeTask } from "../components/CodeTask";
import { Fold } from "../components/Fold";
import { SyntaxPicker } from "../components/SyntaxFold";
import { OfflineBanner, ProgressBar } from "../components/Shell";
import { IconCheck } from "../components/Icons";
import { KEYS, readString, useStoredSet, writeString } from "../lib/storage";

const lessons = (learnData as unknown as { lessons: Lesson[] }).lessons;
const taskCount = lessons.reduce((n, l) => n + l.tasks.length, 0);
const allTaskIds = new Set(lessons.flatMap((l) => l.tasks.map((t) => t.id)));

const code2 = (n: number) => String(n).padStart(2, "0");

/**
 * 基础入门：按顺序学的课程，一次显示一课。
 * #learn/learn-03 打开第 3 课；只有 #learn 时回到上次看的那一课（第一次来是第 1 课）。
 */
export function LearnPage({ hash }: { hash: string }) {
  const done = useStoredSet(KEYS.learnDone);
  const passed = useStoredSet(KEYS.learnPassed);

  const wanted = hash.split("/")[1];
  const current = useMemo(
    () =>
      lessons.find((l) => l.id === wanted) ??
      lessons.find((l) => l.id === readString(KEYS.learnLast)) ??
      lessons[0],
    [wanted],
  );
  const idx = lessons.indexOf(current);
  const prev = lessons[idx - 1];
  const next = lessons[idx + 1];

  useEffect(() => writeString(KEYS.learnLast, current.id), [current.id]);

  // 切换课程时回到这一课的开头（首次进入页面时保持在顶部，能看到标题区）
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    document.getElementById("lesson-top")?.scrollIntoView({ block: "start" });
  }, [current.id]);

  // 窄屏上目录是横向滚动条：把当前课滚到可见位置
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = el.offsetLeft - nav.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
  }, [current.id]);

  const doneCount = lessons.filter((l) => done.set.has(l.id)).length;
  const passedCount = [...passed.set].filter((id) => allTaskIds.has(id)).length;
  const nextUndone = lessons.find((l) => !done.set.has(l.id));

  return (
    <div className="page learn-page">
      <header className="masthead">
        <div>
          <p className="eyebrow">Go · Basics</p>
          <h1>Go 基础入门</h1>
          <p className="lede">
            写给会 JavaScript / TypeScript、刚开始学 Go 的人：{lessons.length} 节课从 Hello World
            讲到用标准库写一个 JSON API。每节课有讲解、和 TypeScript 的逐段对比、易错点，以及可以运行测试的小练习。
          </p>
        </div>
        <dl className="stats stats-lc">
          <div>
            <dt>课程</dt>
            <dd>{lessons.length}</dd>
          </div>
          <div>
            <dt>练习</dt>
            <dd>{taskCount}</dd>
          </div>
          <div>
            <dt>已学完</dt>
            <dd>{doneCount}</dd>
          </div>
        </dl>
        <div className="progress-stack">
          <ProgressBar label="已学完" done={doneCount} total={lessons.length} />
          <ProgressBar label="练习通过" done={passedCount} total={taskCount} />
        </div>
      </header>

      <OfflineBanner />

      <div className="layout learn-layout">
        <nav className="toc" aria-label="课程目录" ref={navRef}>
          <p className="toc-title">{lessons.length} 节课</p>
          {lessons.map((l) => (
            <a
              key={l.id}
              className={"toc-link" + (done.set.has(l.id) ? " is-done" : "")}
              href={`#learn/${l.id}`}
              aria-current={l.id === current.id ? "true" : undefined}
              title={l.title}
            >
              <span className="toc-code">{code2(l.no)}</span>
              <span className="toc-name">{shortTitle(l.title)}</span>
              <span className="toc-count" aria-label={done.set.has(l.id) ? "已学完" : undefined}>
                {done.set.has(l.id) ? <IconCheck /> : null}
              </span>
            </a>
          ))}
          <p className="toc-note">
            {nextUndone && nextUndone.id !== current.id ? (
              <>
                下一节没学完的课：<a href={`#learn/${nextUndone.id}`}>{shortTitle(nextUndone.title)}</a>。
              </>
            ) : null}
            学完一节点底部的「标记为已学完」，进度保存在浏览器里。
          </p>
        </nav>

        <main>
          <LessonView
            key={current.id}
            lesson={current}
            isDone={done.set.has(current.id)}
            onToggleDone={() => done.toggle(current.id)}
            passed={passed.set}
            onPassed={passed.add}
            prev={prev}
            next={next}
          />
        </main>
      </div>

      <footer className="foot">
        课程内容和练习由 <code>content/learn/</code> 生成，练习的参考答案都经过 <code>go test</code> 校验（按 Go 1.24
        编写，涉及更新版本的特性会单独标注）。
      </footer>
    </div>
  );
}

/** 目录里放不下长标题：只取冒号前面的部分。 */
function shortTitle(t: string): string {
  return t.split("：")[0];
}

function LessonView({
  lesson: l,
  isDone,
  onToggleDone,
  passed,
  onPassed,
  prev,
  next,
}: {
  lesson: Lesson;
  isDone: boolean;
  onToggleDone: () => void;
  passed: Set<string>;
  onPassed: (id: string) => void;
  prev?: Lesson;
  next?: Lesson;
}) {
  return (
    <article className="lesson" id="lesson-top" aria-labelledby="lesson-title">
      <header className="cat-head lesson-head">
        <span className="cat-code">
          第 {l.no} 课 / {lessons.length}
        </span>
        {isDone && (
          <span className="lesson-done-tag">
            <IconCheck /> 已学完
          </span>
        )}
        <h2 id="lesson-title">{l.title}</h2>
        <p className="cat-desc">{l.summary}</p>
      </header>

      <Markdown text={l.body} className="md lesson-body" />

      <section className="lesson-sec" aria-labelledby="sec-compare">
        <h3 className="deep-title" id="sec-compare">
          和 TypeScript 对比
        </h3>
        {l.compare.map((p, i) => (
          <div className="cmp" key={i}>
            {p.note && <Markdown text={p.note} className="md cmp-note" />}
            <div className="cmp-grid">
              <figure className="cmp-col cmp-ts">
                <figcaption>TypeScript</figcaption>
                <CodeBlock code={p.ts} lang="typescript" />
              </figure>
              <figure className="cmp-col cmp-go">
                <figcaption>Go</figcaption>
                <CodeBlock code={p.go} />
              </figure>
            </div>
          </div>
        ))}
        {l.compareNote && <Markdown text={l.compareNote} className="md cmp-note" />}
      </section>

      <section className="lesson-sec lesson-pitfalls" aria-labelledby="sec-pitfalls">
        <h3 className="deep-title" id="sec-pitfalls">
          易错点
        </h3>
        <Markdown text={l.pitfalls} className="md" />
      </section>

      {l.tasks.length > 0 && (
        <section className="tasks" aria-label="动手练习">
          <h3 className="tasks-title">
            动手练习
            <span>{l.tasks.length} 个</span>
          </h3>
          <p className="lesson-hint">
            点代码区就能编辑。本地启动运行器（<code>go run ./runner</code>）后可以直接运行测试；在线版也可以展开「参考答案与讲解」对照学习。
          </p>
          {l.tasks.map((t, i) => (
            <CodeTask
              key={t.id}
              task={t}
              label={`练习 ${i + 1}`}
              passed={passed.has(t.id)}
              onPassed={onPassed}
              copyContext={{ heading: `Go 基础入门第 ${l.no} 课「${l.title}」练习 ${i + 1}` }}
            />
          ))}
        </section>
      )}

      {l.practice && (
        <section className="lesson-sec" aria-labelledby="sec-practice">
          <h3 className="deep-title" id="sec-practice">
            在本地动手
          </h3>
          <Markdown text={l.practice} className="md" />
          <Fold title="参考做法" className="fold-solution">
            <Markdown text={l.practiceAnswer ?? ""} className="md explain" />
          </Fold>
        </section>
      )}

      {l.syntax.length > 0 && (
        <section className="lesson-sec" aria-labelledby="sec-syntax">
          <h3 className="deep-title" id="sec-syntax">
            相关语法卡片
          </h3>
          <SyntaxPicker ids={l.syntax} hint="想查更多写法和细节，点一个语法点展开速查卡片，或者到「Go 语法」页查看全部。" />
        </section>
      )}

      <footer className="lesson-foot">
        <button type="button" className={"lesson-mark" + (isDone ? " is-done" : "")} aria-pressed={isDone} onClick={onToggleDone}>
          <IconCheck />
          {isDone ? "已学完（再点一次取消）" : "标记为已学完"}
        </button>
        <nav className="lesson-pager" aria-label="上一课和下一课">
          {prev ? (
            <a className="pager-link" href={`#learn/${prev.id}`}>
              <small>← 上一课</small>
              <span>{prev.title}</span>
            </a>
          ) : (
            <span />
          )}
          {next ? (
            <a className="pager-link is-next" href={`#learn/${next.id}`}>
              <small>下一课 →</small>
              <span>{next.title}</span>
            </a>
          ) : (
            <a className="pager-link is-next" href="#">
              <small>学完了 →</small>
              <span>去面试题库继续练</span>
            </a>
          )}
        </nav>
      </footer>
    </article>
  );
}
