package main

// 基础入门课程：content/learn/*.txt。
//
// 一个文件放一课，开头是课程条目，后面跟着这一课的编程练习：
//
//	=== learn-03                课程 id，learn-两位序号
//	title: 基本类型与类型转换
//	summary: 一句话简介
//	syntax: type-conv, rune     可选，相关的语法速查卡片 id（content/syntax）
//	--- body                    讲解（Markdown）
//	--- compare                 和 TypeScript 对比：每组是可选的说明文字 + ```ts 代码块 + ```go 代码块
//	--- pitfalls                易错点（Markdown）
//	--- practice                可选，不能在页面里运行的动手练习（Markdown）
//	--- practice-answer         可选，上面练习的参考做法（页面上默认折叠）
//
//	=== learn-03-1              练习 id = 课程 id + 序号，格式和 content/bank 的任务完全一样
//	title: …
//	--- desc / solution / test / explain

import (
	"fmt"
	"strings"
)

type ComparePair struct {
	Note string `json:"note,omitempty"`
	TS   string `json:"ts"`
	Go   string `json:"go"`
}

type Lesson struct {
	ID             string        `json:"id"`
	No             int           `json:"no"`
	Title          string        `json:"title"`
	Summary        string        `json:"summary"`
	Body           string        `json:"body"`
	Compare        []ComparePair `json:"compare"`
	CompareNote    string        `json:"compareNote,omitempty"`
	Pitfalls       string        `json:"pitfalls"`
	Practice       string        `json:"practice,omitempty"`
	PracticeAnswer string        `json:"practiceAnswer,omitempty"`
	Syntax         []string      `json:"syntax"`
	Tasks          []Task        `json:"tasks"`
}

// splitLearn 把 content/learn 里的条目分成课程和练习（有 --- solution 的是练习）。
func splitLearn(items []*item) (lessons, tasks []*item) {
	for _, it := range items {
		if _, ok := it.Sections["solution"]; ok {
			tasks = append(tasks, it)
		} else {
			lessons = append(lessons, it)
		}
	}
	return lessons, tasks
}

func buildLessons(lessonItems, taskItems []*item) ([]*Lesson, []string) {
	var problems []string
	var out []*Lesson
	byID := map[string]*Lesson{}
	for i, it := range lessonItems {
		where := fmt.Sprintf("%s:%d", it.File, it.Line)
		l := &Lesson{
			ID:             it.ID,
			No:             i + 1,
			Title:          it.Meta["title"],
			Summary:        it.Meta["summary"],
			Body:           it.Sections["body"],
			Pitfalls:       it.Sections["pitfalls"],
			Practice:       it.Sections["practice"],
			PracticeAnswer: it.Sections["practice-answer"],
			Syntax:         splitList(it.Meta["syntax"]),
			Tasks:          []Task{},
		}
		if l.Syntax == nil {
			l.Syntax = []string{}
		}
		if want := fmt.Sprintf("learn-%02d", i+1); l.ID != want {
			problems = append(problems, fmt.Sprintf("%s: 课程 id 应该是 %s（按文件顺序编号），实际是 %s", where, want, l.ID))
		}
		for _, k := range []string{"title", "summary"} {
			if it.Meta[k] == "" {
				problems = append(problems, fmt.Sprintf("%s [%s]: 缺少 %s", where, it.ID, k))
			}
		}
		for _, s := range []string{"body", "compare", "pitfalls"} {
			if strings.TrimSpace(it.Sections[s]) == "" {
				problems = append(problems, fmt.Sprintf("%s [%s]: 缺少 --- %s", where, it.ID, s))
			}
		}
		if (l.Practice == "") != (l.PracticeAnswer == "") {
			problems = append(problems, fmt.Sprintf("%s [%s]: practice 和 practice-answer 要成对出现", where, it.ID))
		}
		var err error
		if l.Compare, l.CompareNote, err = parseCompare(it.Sections["compare"]); err != nil {
			problems = append(problems, fmt.Sprintf("%s [%s]: compare：%v", where, it.ID, err))
		}
		if byID[l.ID] != nil {
			problems = append(problems, fmt.Sprintf("%s: 课程 %s 重复", where, l.ID))
		}
		byID[l.ID] = l
		out = append(out, l)
	}
	for _, it := range taskItems {
		l := byID[questionOf(it.ID)]
		if l == nil {
			problems = append(problems, fmt.Sprintf("%s:%d: 找不到练习 %s 所属的课程", it.File, it.Line, it.ID))
			continue
		}
		l.Tasks = append(l.Tasks, Task{
			ID:       it.ID,
			Title:    it.Meta["title"],
			Desc:     it.Sections["desc"],
			Starter:  it.Starter,
			Solution: it.Solution,
			Test:     it.Sections["test"],
			Explain:  it.Sections["explain"],
			Race:     it.Race,
		})
	}
	for _, l := range out {
		if len(l.Tasks) == 0 && l.Practice == "" {
			problems = append(problems, fmt.Sprintf("content/learn [%s]: 每课至少要有一个练习（编程任务或 practice）", l.ID))
		}
	}
	return out, problems
}

// parseCompare 把对比区拆成若干组：说明文字（可选）+ ```ts 代码块 + ```go 代码块。
// 最后一组之后剩下的文字作为整体的补充说明。
func parseCompare(md string) (pairs []ComparePair, note string, err error) {
	var (
		prose  []string
		cur    ComparePair
		hasTS  bool
		inCode string
		code   []string
	)
	for _, line := range strings.Split(md, "\n") {
		trimmed := strings.TrimSpace(line)
		if inCode != "" {
			if trimmed == "```" {
				body := strings.Join(code, "\n")
				switch inCode {
				case "ts":
					if hasTS {
						return nil, "", fmt.Errorf("连续两个 ts 代码块，中间缺少 go 代码块")
					}
					cur.Note = strings.TrimSpace(strings.Join(prose, "\n"))
					cur.TS, hasTS, prose = body, true, nil
				case "go":
					if !hasTS {
						return nil, "", fmt.Errorf("go 代码块前面缺少 ts 代码块")
					}
					cur.Go = body
					pairs = append(pairs, cur)
					cur, hasTS = ComparePair{}, false
				}
				inCode, code = "", nil
				continue
			}
			code = append(code, line)
			continue
		}
		if strings.HasPrefix(trimmed, "```") {
			lang := strings.TrimPrefix(trimmed, "```")
			if lang != "ts" && lang != "go" {
				return nil, "", fmt.Errorf("代码块只能是 ts 或 go，遇到了 %q", lang)
			}
			if hasTS && lang == "ts" || hasTS && len(prose) > 0 && strings.TrimSpace(strings.Join(prose, "")) != "" {
				return nil, "", fmt.Errorf("ts 代码块后面应该紧跟 go 代码块")
			}
			inCode = lang
			continue
		}
		prose = append(prose, line)
	}
	if inCode != "" {
		return nil, "", fmt.Errorf("代码块没有结束")
	}
	if hasTS {
		return nil, "", fmt.Errorf("最后一个 ts 代码块缺少对应的 go 代码块")
	}
	if len(pairs) == 0 {
		return nil, "", fmt.Errorf("至少要有一组 ts / go 对比")
	}
	return pairs, strings.TrimSpace(strings.Join(prose, "\n")), nil
}
