# Brand kit · waxfolio

Source artwork for the product mascot. These files are **design references**, not production UI assets.

## Mascot

仓鸮（barn owl）立于蜡封册页之上——与产品标「册页 + 蜡封」同系，青绿 / 米色 / 柔红。

| File | Size | Use |
|------|------|-----|
| [`owl.jpg`](./owl.jpg) | 1024×1024 | Default 3/4 pose (hero, empty states, about later) |
| [`owl-turnaround.jpg`](./owl-turnaround.jpg) | 1024×512 | Front / 3/4 / side turnaround sheet |

## Do not

- Do **not** replace `public/assets/favicon.svg` or `logo-square*` with the owl — small app icons stay the geometric mark.
- Do **not** put the owl into WeCom `template_card` source icons (use `logo-square-640.png`).
- Runtime custom site logos still live under `data/brand/` (gitignored runtime data).

## Production marks

See `docs/UI.md` · 视觉. Shipped icons:

- `public/assets/favicon.svg` — tab / topbar
- `public/assets/logo-square.svg` + `logo-square-640.png` — square app slots
