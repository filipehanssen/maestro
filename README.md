# Maestro 1.0

**Maestro 1.0** is an interactive musical guide (*orientador musical*), not a music teacher, created by **Filipe Hanssen**, a musician and music teacher since 2013 who gives in-person lessons and is building a virtual music learning platform.

## Objective

Guide students musically through an interactive visual interface, demonstrating concepts on musical keyboard and guitar with synchronized voice, sound, and visual feedback.

## Where It Stands

Working local app with interactive musical keyboard and guitar views, voice and text in Portuguese and English, and a dedicated `/admin` page for behavior, context, repertoire, and version history.

## Where It Aims to Go

Integration into `aulas.hanssen.pt` as part of an 8-environment model.

## Demo Videos

Watch all four demos online at [filipehanssen.com/demo-maestro](https://filipehanssen.com/demo-maestro/):

- `Piano Ex.mp4` — voice request forming a C major chord on musical keyboard.
- `Piano Ex 2.mp4` — text request comparing major and minor scales.
- `Guitar Ex.mp4` — C major chord on guitar.
- `Guitar Ex 2.mp4` — A major chord on guitar.

## Running Locally

**Requirements:** Node.js 20+ and an xAI API key (`XAI_API_KEY`). No database is required.

```bash
npm install
cp .env.example .env   # set XAI_API_KEY in .env
npm run dev
```

*Note:* Both `index.html` and `/admin` require the Node server (`npm run dev`, or `npm run build` followed by `npm start`) and cannot be opened as standalone static files.
