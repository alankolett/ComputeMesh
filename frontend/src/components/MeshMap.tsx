import type { Worker } from "../types";

export function MeshMap({workers}: {workers: Worker[]}) {
  const nodes = workers.slice(0, 8).map((worker, index, list) => {
    const angle = 2 * Math.PI * index / list.length - Math.PI / 2;
    return { worker, x: 320 + 242 * Math.cos(angle), y: 143 + 100 * Math.sin(angle) };
  });

  return <svg viewBox="0 0 640 300" className="w-full max-h-[320px]" role="img" aria-label="Worker connections to the compute queue">
    <defs>
      <linearGradient id="lid" x2="1" y2="1">
        <stop stopColor="#506083"/><stop offset="1" stopColor="#26304c"/>
      </linearGradient>
      <radialGradient id="halo">
        <stop stopColor="#795dff" stopOpacity=".48"/><stop offset="1" stopColor="#795dff" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="320" cy="143" rx="158" ry="118" fill="url(#halo)"/>
    {nodes.map(({worker,x,y}) => {
      const line = 'M320 143 L' + (320 + (x-320)*.45) + ' 143 L' + x + ' ' + y;
      return <g key={worker.id}>
        <path d={line} stroke="#414568" strokeWidth="2" fill="none"/>
        {worker.status === "online" && <path d={line} stroke="#af9aff" strokeWidth="2" strokeDasharray="6 10" className="animate-dash-flow" fill="none"/>}
      </g>;
    })}
    <g transform="translate(320 136)" strokeLinejoin="round">
      {[20,10,0].map(offset => <g transform={'translate(0 '+offset+')'} key={offset}>
        <path d="M-52 0v9L0 37 52 9V0" fill="#4636b4" stroke="#a193ff"/>
        <path d="M-52 0 0-28 52 0 0 28Z" fill={offset ? "#342776" : "#8065ff"} stroke="#c2b8ff" strokeWidth="2"/>
      </g>)}
      <path d="M-20 -3 0-14 20-3 0 8Z M-20 5 0 16 20 5" fill="none" stroke="white" strokeWidth="3"/>
      <text textAnchor="middle" y="79" fill="#d5ceff" fontSize="14" fontWeight="600">Queue</text>
    </g>
    {nodes.map(({worker,x,y}) => {
      const color = worker.status === "online" ? "#53eab9" : worker.status === "offline" ? "#ff798b" : "#f8bf59";
      return <g key={worker.id} transform={'translate('+x+' '+y+')'}>
        <title>{worker.name} · {worker.status} · {worker.completed_tasks} tasks</title>
        {[8,-2,-12].map(offset => <g key={offset} transform={'translate(0 '+offset+')'} strokeLinejoin="round">
          <path d="M-28 0V9L0 24 28 9V0" fill="#202943" stroke="#66769e"/>
          <path d="M-28 0 0-15 28 0 0 15Z" fill="url(#lid)" stroke="#8190b9"/>
          <path d="M-22 8l10 5" stroke={color} strokeWidth="2.5"/>
          <path d="M6 16l15-8" stroke="#8092bb" strokeWidth="2"/>
        </g>)}
        <text textAnchor="middle" y="51" fill="#e2e7fa" fontFamily="monospace" fontSize="14">{worker.name.slice(0,13)}</text>
      </g>;
    })}
  </svg>;
}
