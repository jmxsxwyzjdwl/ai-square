---
name: workflow-skill-template
description: Create new project workflow skills using the same pattern as the teacher timetable flow: define triggers, map upstream endpoints, preserve local proxy behavior, and standardize backend plus frontend response shapes. Use when adding more operation flows or packaging an existing project workflow into a reusable skill.
---

# Workflow Skill Template

Use this skill when turning a project-specific operation flow into a reusable project skill.

## Skill creation recipe

1. Define the user-triggered task in one sentence.
2. Identify the backend entry file and frontend entry file.
3. List the upstream endpoint sequence in order.
4. Mark which returned fields are mandatory for downstream steps.
5. Decide the final UI output shape:
   - text
   - choices
   - iframe
   - table/list
   - file/download
6. Write a project skill under `.cursor/skills/<skill-name>/SKILL.md`.

## Recommended SKILL.md structure

```markdown
---
name: your-workflow-name
description: Describe what the workflow does and when to use it.
---

# Your Workflow Name

## Scope
- Backend entry:
- Frontend entry:
- Local routes:

## Current flow
1. ...
2. ...
3. ...

## Important project conventions
- ...

## When extending this workflow
```text
Task Progress:
- [ ] ...
```

## Response patterns
- ...
```

## Checklist for each new operation flow

```text
Task Progress:
- [ ] Confirm the exact user intent and trigger phrases
- [ ] Locate the primary upstream endpoint
- [ ] Locate any dependent follow-up endpoint
- [ ] Record the key response fields needed later
- [ ] Decide whether a local proxy route is required
- [ ] Reuse existing response types where possible
- [ ] Add or update the project skill
- [ ] Verify syntax and recent lints after edits
```

## Naming guidance

- Use lowercase kebab-case names
- Prefer specific names like:
  - `teacher-timetable-workflow`
  - `student-score-query`
  - `exam-arrangement-workflow`
- Avoid vague names like `helper` or `school-flow`

## Project adaptation notes

- Put only project-specific knowledge in the skill.
- Reference concrete files and routes.
- Prefer concise steps over long explanation.
- If the workflow depends on iframe rendering, document both:
  - upstream page URL
  - local proxy URL

## Example directions for future skills

- Teacher timetable query
- Student timetable query
- Exam schedule query
- Classroom occupancy query
- Teaching task detail query
