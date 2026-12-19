import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/index.mjs';
import { engine } from '../server/engine.mjs';
import {
  buildDirectorPrompt,
  extractJson,
  validate,
  snapDuration,
  buildFinalScenes,
  FLOW_INSTRUCTION,
  VALID_DURATIONS
} from '../server/director.mjs';

function invokeApp(app, { method = 'GET', url = '/', body = undefined } = {}) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.method = method;
    req.url = url;
    req.originalUrl = url;
    req.headers = { 'content-type': 'application/json' };
    req.socket = { remoteAddress: '127.0.0.1' };
    req.body = body;
    if (body !== undefined) {
      req._body = true;
    }

    const headers = {};
    const chunks = [];
    const res = new EventEmitter();
    res.statusCode = 200;
    res.locals = {};
    res.setHeader = (k, v) => {
      headers[k.toLowerCase()] = v;
    };
    res.getHeader = (k) => headers[k.toLowerCase()];
    res.removeHeader = (k) => {
      delete headers[k.toLowerCase()];
    };
    res.status = (code) => {
      res.statusCode = code;
      return res;
    };
    res.writeHead = (code, hdrs = {}) => {
      res.statusCode = code;
      for (const [k, v] of Object.entries(hdrs)) {
        headers[k.toLowerCase()] = v;
      }
      return res;
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk !== undefined) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      const text = Buffer.concat(chunks).toString('utf8');
      resolve({ status: res.statusCode, headers, text });
    };
    res.json = (obj) => {
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
      return res;
    };
    res.send = (val) => {
      res.end(typeof val === 'string' || Buffer.isBuffer(val) ? val : JSON.stringify(val));
      return res;
    };

    app.handle(req, res);
  });
}

describe('Google Flow Endpoints & Settings Broadcast', () => {
  const app = createApp();

  it('re-broadcasts Google Flow live settings via /api/flow/sync-settings', async () => {
    const res = await invokeApp(app, { method: 'POST', url: '/api/flow/sync-settings' });
    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.runtime.flowSettings).toBeDefined();
    expect(body.runtime.flowSettings.model).toBe('Omni 1.2 Flash');
    expect(body.runtime.flowSettings.aspectRatio).toBe('9:16');
    expect(body.runtime.flowSettings.outputsCount).toBe('x2');
    expect(body.runtime.flowSettings.durationSeconds).toBe(8);
    expect(body.runtime.flowSettings.resolution).toBe('720p');
  });

  it('validates generation payload with missing prompt', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/generate',
      body: { prompt: '' }
    });
    expect(res.status).toBe(400);
    const body = JSON.parse(res.text);
    expect(body.error).toContain('Please enter a video prompt');
  });

  it('transfers flow generated video to omni publisher via /api/flow/send-to-omni', async () => {
    // Seed a mock result into engine.runtime.flowResults
    engine.runtime.flowResults = engine.runtime.flowResults || [];
    engine.runtime.flowResults.unshift({
      id: 'test-flow-item-1',
      prompt: 'Hyper-realistic coffee steam rising into glass, 4k ultra-detailed',
      aspectRatio: '9:16',
      durationSeconds: 8,
      outputsCount: 'x2',
      status: 'ready',
      progress: 'Generated 100%',
      thumbnailUrl: 'https://flow.google.com/asb/test.jpg',
      videoTitle: 'Coffee steam pouring into glass',
      createdAt: new Date().toISOString()
    });

    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/send-to-omni',
      body: {
        resultId: 'test-flow-item-1',
        caption: 'Morning brew perfection #coffee #viral'
      }
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.store.social.settings.omniCaption).toBe('Morning brew perfection #coffee #viral');
  });

  it('creates and deconstructs story montage script into scenes via /api/flow/montage/create-script', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/montage/create-script',
      body: {
        coreIdea: 'From garage programmer to tech founder celebrating breakthrough app release',
        scenesCount: 4,
        durationPerScene: 8,
        genre: 'drama',
        aspectRatio: '9:16'
      }
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.runtime.storyMontage).toBeDefined();
    expect(body.runtime.storyMontage.scenesCount).toBe(4);
    expect(body.runtime.storyMontage.totalDurationSeconds).toBe(32);
    expect(body.runtime.storyMontage.scenes.length).toBe(4);
    expect(body.runtime.storyMontage.scenes[0].durationSeconds).toBe(8);
    expect(body.runtime.storyMontage.scenes[0].guessedPrompt).toContain('9:16');
  });

  it('deconstructs Arabic comedy joke story into distinct scenes without duplicate prompts', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/montage/create-script',
      body: {
        coreIdea: 'تفكيك القصة والمشاهد (Deconstruct Storyboard)قالك واحد الطفل راح مع يمّاه عند عمتو كي وصلو قالتلها عمتي وين راهم الكلبة تاعك. قالتلو يا وليدي واش من كلبة أنا ما عندي حتى كلبة. قالتلها علاه ماما قاتلي إيا نروحو عند الكلبة تاع عمتك 🤣🤣🤣🤣🤣',
        scenesCount: 3,
        durationPerScene: 8,
        aspectRatio: '9:16'
      }
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    const project = body.runtime.storyMontage;
    expect(project).toBeDefined();
    expect(project.scenes.length).toBe(3);

    const scene1 = project.scenes[0];
    const scene2 = project.scenes[1];
    const scene3 = project.scenes[2];

    // Verify button text residue is completely stripped
    expect(scene1.guessedPrompt).not.toContain('Deconstruct Storyboard');
    expect(scene1.guessedPrompt).not.toContain('تفكيك القصة');
    expect(scene2.guessedPrompt).not.toContain('Deconstruct Storyboard');
    expect(scene3.guessedPrompt).not.toContain('Deconstruct Storyboard');

    // Verify all 3 scenes have distinct prompts (not identical copies!)
    expect(scene1.guessedPrompt).not.toBe(scene2.guessedPrompt);
    expect(scene2.guessedPrompt).not.toBe(scene3.guessedPrompt);
    expect(scene1.guessedPrompt).not.toBe(scene3.guessedPrompt);

    // Verify Veo Safety Filter is applied to bypass policy violations
    expect(scene1.guessedPrompt).toContain('Fictional cinematic scene for a creative family-safe story:');
    expect(scene2.guessedPrompt).toContain('Fictional cinematic scene for a creative family-safe story:');
    expect(scene3.guessedPrompt).toContain('Fictional cinematic scene for a creative family-safe story:');

    // Verify dynamic narrative progression
    expect(scene1.title).toContain('المشهد 1');
    expect(scene2.title).toContain('المشهد 2');
    expect(scene3.title).toContain('المشهد 3');
  });

  it('synthesizes bespoke cinematic aviation and space scenes without raw Arabic text or duplicate prefixes for airplane race to space story', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/montage/create-script',
      body: {
        coreIdea: 'قصة سينمائية: زوج طائرات كانو يتسابقو ومبعد راحو للفضا',
        scenesCount: 3,
        durationPerScene: 8,
        aspectRatio: '9:16'
      }
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    const project = body.runtime.storyMontage;
    expect(project).toBeDefined();
    expect(project.scenes.length).toBe(3);

    const s1 = project.scenes[0];
    const s2 = project.scenes[1];
    const s3 = project.scenes[2];

    // 1. Verify NO raw Arabic text is injected inside English Veo prompts
    expect(/[\u0600-\u06FF]/.test(s1.guessedPrompt)).toBe(false);
    expect(/[\u0600-\u06FF]/.test(s2.guessedPrompt)).toBe(false);
    expect(/[\u0600-\u06FF]/.test(s3.guessedPrompt)).toBe(false);

    // 2. Verify NO human clothing textures template used for planes
    expect(s1.guessedPrompt).not.toContain('detailed clothing textures');
    expect(s2.guessedPrompt).not.toContain('detailed clothing textures');
    expect(s3.guessedPrompt).not.toContain('detailed clothing textures');

    // 3. Verify supersonic jet racing concepts in Scene 1
    expect(s1.guessedPrompt.toLowerCase()).toMatch(/supersonic|aircraft|jet|wings/);
    expect(s1.title).toContain('المشهد 1');

    // 4. Verify stratosphere ascent concepts in Scene 2
    expect(s2.guessedPrompt.toLowerCase()).toMatch(/stratosphere|thrust|cosmic|space|atmosphere/);
    expect(s2.title).toContain('المشهد 2');

    // 5. Verify deep space orbit and zero-g in Scene 3
    expect(s3.guessedPrompt.toLowerCase()).toMatch(/zero-gravity|cosmic|orbit|star|space/);
    expect(s3.title).toContain('المشهد 3');

    // 6. Verify policy safety declaration is at token 0 and NEVER duplicated
    const prefix = 'Fictional cinematic scene for a creative family-safe story:';
    expect(s1.guessedPrompt.startsWith(prefix)).toBe(true);
    expect(s2.guessedPrompt.startsWith(prefix)).toBe(true);
    expect(s3.guessedPrompt.startsWith(prefix)).toBe(true);

    const countPrefixOccurrences = (str) => (str.match(/Fictional cinematic scene for a creative family-safe story:/g) || []).length;
    expect(countPrefixOccurrences(s1.guessedPrompt)).toBe(1);
    expect(countPrefixOccurrences(s2.guessedPrompt)).toBe(1);
    expect(countPrefixOccurrences(s3.guessedPrompt)).toBe(1);
  });

  it('assembles story montage into single unified timeline via /api/flow/montage/assemble', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/montage/assemble',
      body: {}
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.runtime.storyMontage.status).toBe('completed');
  });

  it('sends complete story montage narration to omni publisher via /api/flow/montage/send-to-omni', async () => {
    const res = await invokeApp(app, {
      method: 'POST',
      url: '/api/flow/montage/send-to-omni',
      body: {
        caption: 'قصة سينمائية كاملة: From garage programmer to tech founder'
      }
    });

    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(body.store.social.settings.omniCaption).toContain('قصة سينمائية كاملة');
    expect(body.store.social.settings.omniHashtags).toContain('#story');
  });

  it('validates Director module continuity bible, schema validation, and scene builder', () => {
    const prompt = buildDirectorPrompt('قصة سينمائية عن شاب يخترع سيارة طائرة', '9:16');
    expect(prompt).toContain('STEP 1 - Build the "continuity bible"');
    expect(prompt).toContain('4, 6, 8');

    const rawMock = JSON.stringify({
      continuity: {
        characters: 'Alex, 28, athletic build, brown curly hair, navy denim work jacket.',
        world: 'Sunlit industrial warehouse workshop, metal benches, tools, golden afternoon light.',
        camera: 'ARRI Alexa 35, 35mm anamorphic lens, shallow depth of field, subtle film grain.',
        lighting: 'Warm key light from large industrial windows, soft ambient fill.',
        colorGrade: 'Warm teal-orange, lifted blacks, natural skin tones.'
      },
      scenes: [
        {
          sceneNumber: 1,
          title: 'بداية الابتكار',
          durationSeconds: 8,
          storyBeat: 'الشاب يعمل بجد في ورشته',
          rawConcept: 'لقطة تأسيسية للعمل في الورشة',
          shotSize: 'wide shot',
          cameraAngle: 'eye-level',
          cameraMovement: 'slow push-in',
          continuityNote: 'Opens the film in workshop.',
          guessedPrompt: 'Alex welding the glowing futuristic chassis.'
        },
        {
          sceneNumber: 2,
          title: 'إقلاع السيارة',
          durationSeconds: 6,
          storyBeat: 'السيارة ترتفع بنجاح',
          rawConcept: 'إقلاع السيارة وتحليقها',
          shotSize: 'medium shot',
          cameraAngle: 'low-angle',
          cameraMovement: 'tracking shot',
          continuityNote: 'Vehicle lifts off in same workshop.',
          guessedPrompt: 'The hovering vehicle levitates gracefully.'
        }
      ]
    });

    const parsed = extractJson(rawMock);
    validate(parsed);
    const finalScenes = buildFinalScenes(parsed, '9:16');
    expect(finalScenes.length).toBe(2);
    expect(finalScenes[0].durationSeconds).toBe(8);
    expect(finalScenes[1].durationSeconds).toBe(6);
    expect(finalScenes[0].flowPrompt).toContain('Fictional cinematic scene');
    expect(finalScenes[0].flowPrompt).toContain('ARRI Alexa 35');
    expect(finalScenes[0].flowPrompt).toContain('Alex welding');
    expect(snapDuration(5)).toBe(4); // 5 - 4 = 1 vs 6 - 5 = 1 => 4
    expect(snapDuration(7)).toBe(6);
    expect(snapDuration(8)).toBe(8);
    expect(snapDuration(4)).toBe(4);
  });
});
