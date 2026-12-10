'use strict';

function initQuiz(questions) {
  const get = id => document.getElementById(id);
  const letters = ['A', 'B', 'C'];
  const synth = window.speechSynthesis;
  const picker = get('voice');
  const pace = get('pace');
  const toggle = get('toggle-quiz');
  let selectedVoice;
  let run;
  let round = 0;
  let revealed = false;
  let playbackState = 'ready';

  function loadVoices() {
    const selection = picker.value;
    const voices = (synth?.getVoices() || []).filter(voice => /^pt(?:[-_]|$)/i.test(voice.lang));
    const rank = voice => Number(/pt[-_]br/i.test(voice.lang)) * 4 + Number(/natural|google/i.test(voice.name));
    voices.sort((a, b) => rank(b) - rank(a));
    picker.replaceChildren(...voices.map(voice => new Option(voice.name, voice.voiceURI)));
    if (voices.some(voice => voice.voiceURI === selection)) picker.value = selection;
    get('quick-start').disabled = !voices.length;
    get('voice-test').disabled = !voices.length;
    get('voice-status').textContent = voices.length ? '' : 'Nenhuma voz em português disponível. Tente abrir no Chrome ou Edge com uma voz em português instalada.';
  }

  function pickVoice() {
    selectedVoice = synth?.getVoices().find(voice => voice.voiceURI === picker.value);
    return Boolean(selectedVoice);
  }

  function speak(text, signal, { rate = 1, pitch = 1, maxMs = 35000 } = {}) {
    if (signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = selectedVoice.lang;
      utterance.voice = selectedVoice;
      utterance.rate = Number(pace.value) * rate;
      utterance.pitch = pitch;
      function done() {
        clearTimeout(timeout);
        signal.removeEventListener('abort', cancel);
        resolve();
      }
      function cancel() {
        synth.cancel();
        done();
      }
      const timeout = setTimeout(cancel, maxMs);
      utterance.onend = done;
      utterance.onerror = done;
      signal.addEventListener('abort', cancel, { once: true });
      synth.speak(utterance);
    });
  }

  function wait(time, signal) {
    if (signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      function done() {
        clearTimeout(id);
        signal.removeEventListener('abort', done);
        resolve();
      }
      const id = setTimeout(done, time);
      signal.addEventListener('abort', done, { once: true });
    });
  }

  function render() {
    const [question, alternatives, answer, why] = questions[round];
    get('stage').dataset.phase = revealed ? 'answer' : 'question';
    get('stage').style.setProperty('--hue', String(240 + (round * 29 % 82)));
    get('round').textContent = 'Pergunta ' + (round + 1) + ' de ' + questions.length.toLocaleString('pt-BR');
    get('question').textContent = question;
    get('choices').replaceChildren(...alternatives.map((option, index) => {
      const row = document.createElement('div');
      const letter = document.createElement('span');
      row.className = 'choice' + (revealed && index === answer ? ' correct' : '');
      row.style.animationDelay = index * 80 + 'ms';
      letter.className = 'letter';
      letter.textContent = letters[index];
      row.append(letter, document.createTextNode(option));
      return row;
    }));
    get('prompt').textContent = revealed ? 'Resposta · ' + letters[answer] : 'Responda A, B ou C no chat';
    get('reason').textContent = revealed ? why : '';
    get('score').textContent = revealed ? 'Acertou? Digita EU no chat.' : 'A resposta aparece ao final da contagem';
  }

  function timer(seconds, label = '00:' + String(seconds).padStart(2, '0')) {
    get('timer').textContent = label;
    get('timebar').style.width = seconds * 10 + '%';
  }

  async function countdown(signal) {
    const deadline = performance.now() + 10000;
    for (let seconds = 10; seconds > 0 && !signal.aborted; seconds--) {
      timer(seconds);
      if (seconds <= 5) void speak(String(seconds), signal, { rate: 1.15, pitch: 1.07, maxMs: 850 });
      await wait(Math.max(0, deadline - (seconds - 1) * 1000 - performance.now()), signal);
    }
  }

  const openings = ['Vamos nessa!', 'Olha essa!', 'Quero ver essa!', 'Presta atenção nessa!'];
  const prompts = ['Manda a letra no chat. Dez segundos, valendo!', 'Qual é seu palpite? Você tem dez segundos!', 'A, B ou C? Responde no chat. Valendo!'];
  const reactions = ['Boa! Quem acertou, digita eu!', 'Acertou essa? Digita eu no chat!', 'Parabéns a quem acertou! Agora, vamos pra próxima.'];

  function invitation(number) {
    if (number % 24 === 0) return 'Se estiver curtindo o quiz e quiser apoiar a live, presentes são bem-vindos. Obrigado pela companhia!';
    if (number % 16 === 0) return 'Compartilha a live com alguém que toparia esse desafio!';
    if (number % 8 === 0) return 'Se você está curtindo o desafio, deixa um like pra gente!';
    return '';
  }

  async function playRound(signal) {
    revealed = false;
    render();
    timer(10, 'Ouça');
    const [question, alternatives, answer, why] = questions[round];
    const spokenChoices = alternatives.map((option, index) => 'Letra ' + letters[index] + ': ' + option + '.').join(' ');
    await speak(openings[round % openings.length] + ' ' + question, signal, { rate: 1.03, pitch: 1.08 });
    await speak(spokenChoices, signal);
    await speak(prompts[round % prompts.length], signal, { rate: 1.06, pitch: 1.06 });
    if (signal.aborted) return;
    await countdown(signal);
    if (signal.aborted) return;
    revealed = true;
    render();
    timer(0, 'Resposta');
    await speak('A resposta é... letra ' + letters[answer] + '! ' + alternatives[answer] + '. ' + why, signal, { pitch: 1.09 });
    await speak(reactions[round % reactions.length], signal, { rate: 1.06, pitch: 1.1 });
    const ask = invitation(round + 1);
    if (ask) {
      if (!signal.aborted) get('score').textContent = ask;
      await speak(ask, signal, { rate: 1.03 });
    }
    await wait(1000, signal);
    if (!signal.aborted) round++;
  }

  async function begin() {
    run?.abort();
    run = new AbortController();
    const { signal } = run;
    playbackState = 'playing';
    toggle.textContent = 'Pausar';
    toggle.setAttribute('aria-label', 'Pausar quiz');
    toggle.hidden = false;
    while (round < questions.length && !signal.aborted) await playRound(signal);
    if (signal.aborted) return;
    playbackState = 'ended';
    toggle.textContent = 'Reiniciar';
    toggle.setAttribute('aria-label', 'Reiniciar quiz');
    get('timer').textContent = 'Fim';
    get('score').textContent = 'Todas as perguntas foram exibidas.';
  }

  function onToggle() {
    if (playbackState === 'playing') {
      run.abort();
      playbackState = 'paused';
      toggle.textContent = 'Continuar';
      toggle.setAttribute('aria-label', 'Continuar quiz');
      get('timer').textContent = 'Pausado';
      get('score').textContent = 'Ao continuar, esta pergunta será lida de novo.';
    } else if (playbackState !== 'ready') {
      if (playbackState === 'ended') round = 0;
      void begin();
    }
  }

  get('voice-test').onclick = () => {
    if (!pickVoice()) return;
    run?.abort();
    run = new AbortController();
    void speak('Vamos nessa! Você tem dez segundos. Letra A, letra B ou letra C? Valendo!', run.signal, { rate: 1.04, pitch: 1.08 });
  };
  get('quick-start').onclick = () => {
    if (playbackState !== 'ready' || !pickVoice()) return;
    get('setup').hidden = true;
    document.documentElement.requestFullscreen?.().catch(() => {});
    void begin();
  };
  toggle.onclick = onToggle;
  window.addEventListener('keydown', event => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.code !== 'Space' || /^(BUTTON|INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
    if (playbackState === 'ready') return;
    event.preventDefault();
    onToggle();
  });
  window.addEventListener('pagehide', () => run?.abort());
  synth?.addEventListener('voiceschanged', loadVoices);
  loadVoices();
  render();
  timer(10, 'Ouça');
}

if (Array.isArray(window.quizQuestions) && window.quizQuestions.length) {
  initQuiz(window.quizQuestions);
} else {
  document.getElementById('voice-status').textContent = 'As perguntas não carregaram. Atualize a página para tentar novamente.';
}
