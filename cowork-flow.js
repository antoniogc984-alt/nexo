// Textos y decisiones del cowork entre agentes. Sin interfaz ni procesos, para poder probarlo aparte.
// Lo usan el renderer (window.CoworkFlow) y las pruebas (require).
(root => {
  const MAX_CORRECTIONS = 2;
  // Windows limita la línea de comandos a unos 32 000 caracteres: los textos largos se recortan
  const clip = (text, max) => { const value = String(text || '').trim(); return value.length > max ? `${value.slice(0, max)}\n[…recortado]` : value; };
  const clipEnd = (text, max) => { const value = String(text || '').trim(); return value.length > max ? `[…recortado]\n${value.slice(-max)}` : value; };
  const cleanPath = file => String(file || '').trim().replace(/^[`'"]+|[`'"]+$/g, '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  const list = files => (files?.length ? files.map(file => `- ${file}`).join('\n') : '- (ninguno indicado)');

  function worthCowork(text) {
    const value = String(text || '');
    return value.trim().split(/\s+/).length > 25
      || /(^|[^\p{L}])(implement|program|crea|añad|agreg|constru|desarroll|escrib|correg|corrig|arregl|repar|refactor|migr|optimiz|mejor|cambi|modific|actualiz|integr|diseñ|analiz|audit|investig|revis|compar|planific|bug|error|prueba|test|código|codigo|build|fix|add|write|create|update)/iu.test(value);
  }

  function diffSnapshots(before, after) {
    if (!before || !after) return null;
    const changes = [];
    for (const file of Object.keys(after)) {
      if (!before[file]) changes.push({ file, kind: 'nuevo' });
      else if (before[file] !== after[file]) changes.push({ file, kind: 'modificado' });
    }
    for (const file of Object.keys(before)) if (!after[file]) changes.push({ file, kind: 'borrado' });
    return changes.sort((a, b) => a.file.localeCompare(b.file));
  }

  function changesText(changes) {
    if (!changes) return 'Nexo no pudo detectar los archivos cambiados: búscalos tú, por ejemplo con git status y git diff.';
    if (!changes.length) return 'No cambió ningún archivo: revisa la respuesta.';
    const shown = changes.slice(0, 80).map(({ file, kind }) => `- ${file} (${kind})`);
    if (changes.length > 80) shown.push(`- … y ${changes.length - 80} más`);
    return shown.join('\n');
  }

  // ---------- Repartir ----------
  function planPrompt({ task, principal, guest }) {
    return `Vas a repartir una tarea con ${guest}, otro agente que trabajará a la vez que tú en esta misma carpeta. Tú eres ${principal}, el principal.

Ahora SOLO planifica: mira lo imprescindible del proyecto y no crees ni modifiques ningún archivo.

Divide la tarea en dos partes de esfuerzo parecido que se puedan hacer a la vez, sin que ninguna espere a la otra. Cada archivo pertenece a una sola parte. Si las partes se conectan, define en "contrato" los nombres, firmas y formatos exactos que ambos deben respetar.

Si no se puede dividir con sentido (muy pequeña, o todo está en un mismo archivo), dilo con "repartir": false.

Explica el reparto en dos o tres frases y termina con un único bloque así:
\`\`\`json
{"repartir": true, "motivo": "", "contrato": "", "principal": {"tarea": "", "archivos": ["ruta/relativa"]}, "companero": {"tarea": "", "archivos": ["ruta/relativa"]}}
\`\`\`

TAREA:
${clip(task, 12000)}`;
  }

  function jsonObjects(text) {
    const found = [];
    for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
      let depth = 0, quoted = false;
      for (let i = start; i < text.length; i++) {
        const char = text[i];
        if (quoted) { if (char === '\\') i++; else if (char === '"') quoted = false; continue; }
        if (char === '"') quoted = true;
        else if (char === '{') depth++;
        else if (char === '}' && --depth === 0) {
          try { found.push(JSON.parse(text.slice(start, i + 1))); start = i; } catch {}
          break;
        }
      }
    }
    return found;
  }

  function parsePlan(text) {
    const plan = jsonObjects(String(text || '')).filter(item => item && typeof item.repartir === 'boolean').at(-1);
    if (!plan) return { split: false, reason: 'no entregó un reparto claro' };
    if (!plan.repartir) return { split: false, reason: clip(plan.motivo, 200) || 'la tarea no se puede dividir con sentido' };
    const part = value => ({
      task: String(value?.tarea || '').trim(),
      files: [...new Set((Array.isArray(value?.archivos) ? value.archivos : []).map(cleanPath).filter(Boolean))]
    });
    const principal = part(plan.principal), guest = part(plan.companero);
    if (!principal.task || !guest.task) return { split: false, reason: 'el reparto dejó a un agente sin tarea' };
    // Un archivo en las dos listas se queda solo con el principal
    const own = new Set(principal.files.map(file => file.toLowerCase()));
    const shared = guest.files.filter(file => own.has(file.toLowerCase()));
    guest.files = guest.files.filter(file => !own.has(file.toLowerCase()));
    if (shared.length && !guest.files.length) return { split: false, reason: 'las dos partes tocan los mismos archivos' };
    return { split: true, contract: clip(plan.contrato, 4000), principal, guest };
  }

  function partPrompt({ task, me, other, mine, theirs, contract, isGuest }) {
    return `${isGuest ? `Eres ${me}. ${other} y tú os habéis repartido una tarea y trabajáis a la vez en esta misma carpeta.` : `Reparto acordado. ${other} ya está haciendo su parte a la vez que tú.`}

TU PARTE:
${clip(mine.task, 5000)}

TUS ARCHIVOS:
${list(mine.files)}

PARTE DE ${other.toUpperCase()} (no la hagas):
${clip(theirs.task, 3000)}

ARCHIVOS DE ${other.toUpperCase()} (no los crees, edites ni borres):
${list(theirs.files)}
${contract ? `\nCONTRATO QUE AMBOS RESPETÁIS:\n${contract}\n` : ''}${isGuest ? `\nOBJETIVO GENERAL, solo como contexto:\n${clip(task, 6000)}\n` : ''}
Haz tu parte completa ahora. Si la otra parte aún no existe, no la esperes ni la sustituyas: apóyate en el contrato. Comprueba lo que puedas de lo tuyo sin tocar nada ajeno. No hagas commits.
Termina con un informe breve: archivos cambiados, qué comprobaste y qué falta.`;
  }

  function delegatePrompts({ task, subtask, principal, guest }) {
    return {
      principal: `${clip(task, 14000)}

---
Nota de Nexo: ${guest} está haciendo a la vez, en esta misma carpeta, esta subtarea. No la hagas tú ni toques sus archivos:
${clip(subtask, 3000)}
Haz todo lo demás. No esperes a ${guest}: al final recibirás su informe para unirlo.`,
      guest: `Eres ${guest}. ${principal} trabaja a la vez que tú en esta misma carpeta y te ha delegado una subtarea.

TU ÚNICA SUBTAREA:
${clip(subtask, 3000)}

OBJETIVO GENERAL, solo como contexto (lo hace ${principal}):
${clip(task, 6000)}

Haz la subtarea de verdad, tocando solo los archivos que necesita. No hagas el resto ni hagas commits.
Termina con un informe breve: archivos cambiados, qué comprobaste y qué falta.`
    };
  }

  function integratePrompt({ guest, result, changes, trespassed }) {
    if (!result.ok) return `${guest} no pudo terminar su parte. Motivo: ${clipEnd(result.error, 600) || 'desconocido'}

Puede haber dejado archivos a medias. Archivos que han cambiado desde el principio:
${changesText(changes)}

Termina tú su parte, comprueba que todo funciona junto y resume qué quedó hecho.`;
    return `${guest} terminó su parte. Su informe (compruébalo, no lo des por bueno):
${clipEnd(result.text, 6000)}

Archivos que han cambiado desde el principio:
${changesText(changes)}
${trespassed?.length ? `\nATENCIÓN: ${guest} tocó archivos que eran tuyos. Revisa que no se haya perdido nada:\n${list(trespassed)}\n` : ''}
Ahora une las dos partes: lee lo que hizo ${guest}, comprueba que encaja con lo tuyo, ejecuta las pruebas o comprobaciones del proyecto y corrige lo que falle.
Termina con un resumen breve: qué hizo cada uno, qué comprobaste y el resultado.`;
  }

  // ---------- Supervisar ----------
  function reviewPrompt({ task, principal, guest, answer, changes, previous, round }) {
    return `Eres ${guest} y supervisas el trabajo que ${principal} acaba de TERMINAR en esta carpeta. Solo lees y compruebas: no modifiques ningún archivo.

LO QUE PIDIÓ EL USUARIO:
${clip(task, 8000)}

ARCHIVOS QUE CAMBIÓ ${principal.toUpperCase()}:
${changesText(changes)}

LO QUE ${principal.toUpperCase()} DICE QUE HIZO (no te fíes, compruébalo):
${clipEnd(answer, 5000)}
${previous ? `\nEsta es la revisión número ${round}. Antes pediste estos cambios; comprueba uno por uno si están resueltos:\n${clipEnd(previous, 4000)}\n` : ''}
Lee los archivos reales. Comprueba que cumplen lo pedido y busca errores, casos sin cubrir y cosas que se rompan. Ejecuta las pruebas si tus permisos lo permiten; si no, razona sobre el código.
Pide cambios solo por problemas reales de lo pedido, no por gustos ni por mejoras fuera de alcance. Para cada uno indica archivo, qué falla y con qué caso.

La última línea debe ser exactamente una de estas:
VEREDICTO: APROBADO
VEREDICTO: CAMBIOS
VEREDICTO: BLOQUEADO
Usa BLOQUEADO si no pudiste leer los archivos necesarios. Nunca apruebes algo que no has podido ver.`;
  }

  function parseVerdict(text) {
    const found = [...String(text || '').matchAll(/VEREDICTO\s*:?[\s*_`]*(APROBADO|CAMBIOS|BLOQUEADO)/giu)].at(-1)?.[1].toUpperCase();
    return { APROBADO: 'approved', CAMBIOS: 'changes', BLOQUEADO: 'blocked' }[found] || 'unclear';
  }

  function fixPrompt({ guest, review }) {
    return `${guest} ha supervisado tu trabajo y pide cambios:

${clipEnd(review, 8000)}

Comprueba cada punto en el código. Corrige los que sean ciertos y vuelve a ejecutar las pruebas. Si alguno no es correcto, no lo apliques y explica por qué con una prueba concreta.
Termina con un resumen breve, punto por punto. ${guest} lo volverá a revisar.`;
  }

  // ---------- Comparar ----------
  function alternativePrompt({ task, principal, guest }) {
    return `Eres ${guest}. ${principal} está resolviendo esta tarea a la vez que tú. Tú solo lees: no modifiques archivos.

TAREA:
${clip(task, 12000)}

Propón cómo la resolverías tú, con criterio propio y mirando los archivos que necesites. Entrega en menos de 450 palabras: el enfoque, los archivos que tocarías, los fragmentos clave y los riesgos que ${principal} podría pasar por alto.`;
  }

  function comparePrompt({ guest, text }) {
    return `Mientras trabajabas, ${guest} preparó por su cuenta esta alternativa:

${clipEnd(text, 7000)}

Compárala con lo que hiciste. Si resuelve algo mejor o descubre un fallo tuyo, aplícalo y compruébalo. Si no, deja lo tuyo como está.
Di en pocas líneas qué tomaste, qué descartaste y por qué.`;
  }

  // Archivos del principal que el invitado editó según sus propias acciones
  function trespassedFiles(segments, files) {
    const edits = (segments || []).filter(seg => seg.type === 'tool' && seg.kind === 'edit').map(seg => `${seg.detail}\n${seg.output || ''}`.replace(/\\/g, '/').toLowerCase()).join('\n');
    const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (files || []).filter(file => new RegExp(`(^|[\\s/])${escape(file.toLowerCase())}($|[\\s,])`, 'm').test(edits));
  }

  const api = { MAX_CORRECTIONS, worthCowork, diffSnapshots, changesText, planPrompt, parsePlan, partPrompt, delegatePrompts, integratePrompt, reviewPrompt, parseVerdict, fixPrompt, alternativePrompt, comparePrompt, trespassedFiles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CoworkFlow = api;
})(typeof window !== 'undefined' ? window : globalThis);
