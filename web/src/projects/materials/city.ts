import type { Metal } from "./model";

// The skyline is decorative. All measurements start at street level (y = 200).
const sky = `<path fill="#faf6ea" d="M0 0h1000v200H0z"/>
<circle cx="542" cy="106" r="77" fill="#edb645"/>
<path fill="#faf6ea" d="M411 71h111q-7-8-24-8-25-24-43 0-23-1-44 8M548 114h136q-10-10-30-10-18-27-48-7-18-5-25 9-17-1-33 8"/>
<path fill="#dde0ce" d="M0 107l77 11 99-21 94 32 67-8 131 15 68-15 58 11 88-15 85 12 148-16 85-1v88H0z"/>
<path fill="#b9c9b9" d="M0 138h38v-15h34v-17h39v23h57V94h23V74h28v49h47V96h18v23h31V94h24v-9h19v41h53v-16h28v45h40v-13h26v-31h20v33h39v-10h16v-10h28v24h31v-29h29V84h27v34h16V69h29v32h25V79h33v39h64V86h19v24h27V82h25v26h15V73h19v30h33v97H0z"/>
<path fill="none" stroke="#172f32" stroke-width="2.8" d="M376 48q12 0 16 8 7-10 18-11m-49 23q8-1 12 5 4-6 12-7m209-23q8 0 12 5 4-8 14-9"/>`;

const construction = `<path fill="#67968a" d="M0 147h22V98h43V70h33v53h44V92h31v40h27v66H0z"/>
<path fill="#00685e" d="M21 104h47v89H21zm45-34h47v123H66z"/>
<path fill="#172f32" d="M66 70h12v123H66zm-46 30h46v5H20zm45-34h49v5H65z"/>
<path stroke="#ecda9e" stroke-width="5" stroke-dasharray="5 6" d="M84 80h24M84 91h24M84 102h24M84 113h24M84 124h24M30 114h30m-30 12h30"/>
<path fill="#eab346" d="M164 14h12v163h-12zM103 39h212v10H103z"/>
<g fill="none" stroke="#172f32" stroke-width="2.5">
<path d="M103 49V39h212v10zm8-10 59-30 116 30m-122 0V15l6-6 6 6v24m0 10v104m-12-104v115"/>
<path stroke-width="1.5" d="M107 48l10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9 10 9 10-9M164 49l12 12-12 12 12 12-12 12 12 12-12 12 12 12-12 12M268 49v19l-16 14m16-14 16 14"/>
</g>
<path fill="#172f32" d="M103 49h23v13h-23zm75 0h17v18h-17zm63 31h55v5h-55z"/>
<path fill="#ecb851" d="M181 52h11v9h-11z"/>
<path fill="#88a99a" d="M202 116h59v78h-59z"/>
<path fill="#00685e" d="M202 119h27v76h-27zm61 23h51v52h-51z"/>
<path stroke="#172f32" stroke-width="4" fill="none" d="M200 119V93m31 24V93m31 101V93m30 101V93m17 101v-76m-114-17h104m-104 18h120m-120 19h120m-120 19h120m-120 19h120"/>
<path fill="#f3e8cd" d="M96 139h58v54H96zm68 9h43v45h-43z"/>
<path fill="#172f32" d="M86 142l38-29 39 29zm62 12 36-26 35 26zM0 143l33-24 34 24v50H0z"/>
<path fill="#00685e" d="M42 157h41v36H42zm55-15h19v51H97zm68 12h13v39h-13z"/>
<path stroke="#172f32" stroke-width="7" stroke-dasharray="7 7" d="M121 153h27m-27 14h27m34-4h22m-22 14h22"/>
<path fill="#e9b64c" d="M12 149h9v12h-9zm17 0h9v12h-9zm90 30h10v14h-10zM53 167h10v11H53zM72 167h10v11H72z"/>`;

const bridge = `<path fill="#538e83" d="M310 168h310v26H310z"/>
<path fill="none" stroke="#f8efd9" stroke-width="2" d="M354 180h30m16-4h45m-94 11h81m9-4h40m31 2h45m-29-8h66m-32 12h41"/>
<path fill="none" stroke="#172f32" d="M296 163h330m-294 0v31m80-116v116m84-31v31m70-31v31" stroke-width="7"/>
<path fill="none" stroke="#00685e" stroke-width="3" d="M314 162C356 157 398 132 412 78c17 58 65 84 127 84M412 78l-62 84m62-84-30 84m30-84 30 84m-30-84 66 84m-66-84 106 84"/>
<path fill="#172f32" d="M404 76h16v8h-16z"/>
<path fill="#e3a23a" d="M466 146h31v12h-31zm33 4h8l5 8h-13z"/>
<path stroke="#172f32" stroke-width="6" stroke-dasharray="6 19" d="M473 159h34"/>`;

const industry = `<g stroke="#994321" fill="none" stroke-width="2.5">
<path d="M764 137l26-111 26 111m-43-36 33-27h-32l27-23h-22l16-10m11 60-33-27m-4-1h43m-47 29h50m-49-3 45 34m2-34-44 34m8-82h26"/>
<path stroke-width="1.75" d="M777 51Q712 105 654 98M769 73Q706 119 654 110M803 51Q892 113 1000 27M812 73Q899 135 1000 49"/>
</g>
<path fill="#994321" d="M652 98h5v45h-5z"/>
<path fill="#e1a47d" d="M551 192v-45l46-26v25l47-25v25l46-25v72zM866 65h27v96h-27z"/>
<path fill="#a24a29" d="M881 65h12v96h-12zM856 115h117v77H856z"/>
<path fill="#172f32" d="M862 64h35v7h-35zm-13 48h125v7H849zM551 147l46-26v9l-46 26zm47 0 46-26v9l-46 26zm46 0 46-26v9l-46 26z"/>
<path stroke="#f7e5b7" stroke-width="8" d="M866 82h27m-27 16h27m-331 61h27m19 0h27m19 0h27"/>
<path fill="#172f32" d="M712 122h146v71H712zm158 9h17v20h-17zm25 0h17v20h-17zm25 0h17v20h-17zm25 0h17v20h-17z"/>
<rect x="728" y="106" width="97" height="70" rx="4" fill="#172f32"/>
<path fill="#f4d493" d="M734 112h85v56h-85z"/>
<g stroke="#9e4628" fill="none" stroke-width="3">
<path d="M734 133h17l8 8h28l12-12h19m-84-8h23l6 7h27m-50 30h17l8-8h20m32 4h-13l-6-6"/>
<circle cx="790" cy="128" r="3"/><circle cx="785" cy="150" r="3"/><circle cx="798" cy="148" r="3"/>
</g>
<path fill="#f7e7bc" d="M773 176h8v8h15v3h-38v-3h15z"/>
<path fill="#d28756" d="M823 171h177v22H823z"/>
<path fill="#172f32" d="M842 162h117v31H842zm122-3h36v34h-36z"/>
<path stroke="#faf6ea" stroke-width="2" fill="#b34520" d="M563 184v-15l29-5 25-23h54l24 21 21 5v18H563z"/>
<path fill="#172f32" d="M604 163l17-17h21v17zm44-17h20l18 17h-38z"/>
<path stroke="#f6df9a" stroke-width="5" d="M564 172h12m127-1h11"/>
<g fill="#172f32" stroke="#faf6ea" stroke-width="3">
<circle cx="593" cy="183" r="11"/><circle cx="687" cy="183" r="11"/>
</g>
<path fill="#faf6ea" d="M590 180h6v6h-6zm94 0h6v6h-6z"/>`;

const ground = `<path fill="#172f32" d="M0 193h1000v7H0z"/>
<path stroke="#faf6ea" stroke-width="1.5" stroke-dasharray="14 14" d="M0 196h1000"/>
<path fill="#eedab5" d="M0 200h1000v240H0z"/>
<path fill="#d7bb8d" d="M0 227q105 5 175 22t127 6l140-14 41 8 102-11 164 5 119-14 132-3v214H0z"/>
<path fill="#e7cda3" d="M0 279l88-21 215 26 157-12 47 5 99-11 205 19 189-27v182H0z"/>
<path fill="#d4b68b" d="M0 313q114-9 217 18t232-7l96-16 236 28 219-38v142H0z"/>
<path fill="#dcb883" d="M0 342l98 15 172-10 205-7 54-5 241 33 230-38v110H0z"/>
<path fill="#cba77b" d="M0 405l149-21 252 22 107-31 114 8 182 18 196-51v90H0z"/>
<path fill="#b99671" d="M0 421l144-11 177 25 187-34 61 6 114 23 142-11 175-32v53H0z"/>
<g stroke="#faf6ea" fill="none" opacity=".55" stroke-width="2">
<path d="M0 234l85 6m349 7 47 9 95-10m371-10 53-2M0 320l95-4m338 16 111-17 68 10m287-1 101-18M0 394l47-6m382-1 78-22 70 5m350-13 73-16"/>
</g>`;

const seams: Record<Metal, string> = {
  copper: "#bc6236",
  iron: "#744b3f",
  aluminium: "#d8dace",
  nickel: "#8a9b82",
};

function excavation(
  x: number,
  tonnes: number | null,
  maximum: number,
  left: boolean,
) {
  if (tonnes === null)
    return `<path d="M${x + 176} 216l28 28m-28 0 28-28" stroke="#172f32" stroke-width="5"/>`;
  const depth = (240 * tonnes) / maximum;
  return `<g transform="translate(${x} 200)">
  <rect data-pit="${left ? "construction" : "groups"}" width="380" height="${depth}" fill="${left ? "#00685e" : "#b34520"}"/>
  <g transform="scale(1 ${depth / 240})">
    <path fill="#172f32" opacity=".23" d="M0 0h21v35h14v41h16v34h16v35h15v40h17v32h17v23H0zM380 0v240H264v-23h17v-32h17v-40h15v-35h16V76h16V35h14V0z"/>
    <path fill="#172f32" opacity=".18" d="M0 35l21 8v33L0 110zm380 0-21 8v33l21 34zM35 100l15 10v35l-15 17zm310 0-15 10v35l15 17zM46 177l34 8v32l-34-18zm288 0-34 8v32l34-18z"/>
    <path fill="none" stroke="#faf6ea" opacity=".31" stroke-width="2" d="M0 35h35v41h16v34h16v35h15v40h17v32h17M380 35h-35v41h-16v34h-16v35h-15v40h-17v32h-17"/>
    <path fill="#172f32" opacity=".8" d="M0 236h380v4H0z"/>
  </g>
</g>`;
}

export function city(
  left: number | null,
  right: number | null,
  maximum: number,
  metal: Metal,
): string {
  const guides = Array.from(
    { length: Math.ceil(maximum / 10_000_000) - 1 },
    (_, i) => `M0 ${200 + 240 * (((i + 1) * 10_000_000) / maximum)}h1000`,
  ).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 440" aria-hidden="true">
${sky}${construction}${bridge}${industry}${ground}
<path fill="${seams[metal]}" d="M0 247l115 15-115-6zM0 353l113 16L0 367zM438 287l27 4 43-7 60 4-47 3-38 7zM440 370l73-25 48 10-54-4zM922 284l78-14v8zM925 384l75-23v11z"/>
${excavation(60, left, maximum, true)}
${excavation(560, right, maximum, false)}
<path d="${guides}" stroke="#faf6ea" stroke-width="1.6" opacity=".36"/>
</svg>`;
}
