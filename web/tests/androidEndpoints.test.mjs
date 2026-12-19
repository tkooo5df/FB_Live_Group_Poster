import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/index.mjs';
import { buildAndroidActionShellCommand, parseAdbMdnsServices } from '../server/androidManager.mjs';
import { buildIosPointerActions, parseWdaXmlSource } from '../server/iosManager.mjs';
import {
  buildUppRemovalActionSteps,
  classifyAndroidSnapchatScreen,
  findAddedMenuButton,
  findConfirmYesButton,
  findIosAddedMenuButton,
  findIosConfirmYesButton,
  findIosRecentlyAddedCandidates,
  findMenuDoneOrProfileClose,
  findRecentlyAddedCandidates,
  inspectIosProfilePage,
  inspectProfilePage
} from '../server/snapchatCleanup.mjs';
import { parseGeteventTouchDevices, scaleTouchCoord } from '../server/touchRecorder.mjs';
import { parseWhatsAppContacts, renderWhatsAppMessage } from '../server/whatsappManager.mjs';

function invokeApp(app, { method = 'GET', url = '/', body = undefined } = {}) {
  return new Promise((resolve, reject) => {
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
    res.set = (k, v) => {
      res.setHeader(k, v);
      return res;
    };
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      return true;
    };
    res.end = (chunk) => {
      if (chunk !== undefined) res.write(chunk);
      resolve({
        status: res.statusCode,
        headers,
        text: Buffer.concat(chunks).toString('utf8')
      });
    };
    res.json = (data) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(data));
    };
    res.send = (data) => {
      res.end(data);
    };

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else res.status(404).end('Not Found');
    });
  });
}

describe('Android & Snapchat API endpoints', () => {
  const app = createApp();

  it('serves /api/android/status with device and Device Hub metadata', async () => {
    const res = await invokeApp(app, { method: 'GET', url: '/api/android/status' });
    expect(res.status).toBe(200);
    const body = JSON.parse(res.text);
    expect(typeof body.online).toBe('boolean');
    expect(typeof body.deviceHubOnline).toBe('boolean');
    expect(Array.isArray(body.devices)).toBe(true);
    expect(typeof body.width).toBe('number');
    expect(typeof body.height).toBe('number');
  });

  it('rejects invalid tap coordinates, empty text, and disallowed keycodes', async () => {
    const badTap = await invokeApp(app, {
      method: 'POST',
      url: '/api/android/tap',
      body: { x: -5, y: 100 }
    });
    expect(badTap.status).toBe(400);

    const badText = await invokeApp(app, {
      method: 'POST',
      url: '/api/android/text',
      body: { text: '' }
    });
    expect(badText.status).toBe(400);

    const badKey = await invokeApp(app, {
      method: 'POST',
      url: '/api/android/key',
      body: { keycode: 'KEYCODE_INVALID_TEST' }
    });
    expect(badKey.status).toBe(400);
  });

  it('serves and updates Snapchat cleanup state and settings', async () => {
    const getRes = await invokeApp(app, {
      method: 'GET',
      url: '/api/android/snapchat/cleanup/state'
    });
    expect(getRes.status).toBe(200);
    const body = JSON.parse(getRes.text);
    expect(body.runtime).toBeDefined();
    expect(Array.isArray(body.removedHistory)).toBe(true);

    const putRes = await invokeApp(app, {
      method: 'PUT',
      url: '/api/android/snapchat/cleanup/settings',
      body: { maxRemovePerRun: 15, delaySeconds: 4, dryRun: true }
    });
    expect(putRes.status).toBe(200);
    const updated = JSON.parse(putRes.text);
    expect(updated.settings.maxRemovePerRun).toBe(15);
    expect(updated.settings.delaySeconds).toBe(4);
    expect(updated.settings.dryRun).toBe(true);

    // Reset dryRun back to false
    await invokeApp(app, {
      method: 'PUT',
      url: '/api/android/snapchat/cleanup/settings',
      body: { maxRemovePerRun: 25, delaySeconds: 3, dryRun: false }
    });
  });

  it('parses Snapchat RECENTLY ADDED rows, profile SNAP button, ADDED menu, and YES confirmation', () => {
    const mockListLayout = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          { class: 'android.widget.TextView', text: 'RECENTLY ADDED', bounds: '[40,260][400,320]' },
          {
            class: 'android.view.ViewGroup',
            bounds: '[0,340][1080,500]',
            children: [
              { class: 'android.widget.ImageView', 'resource-id': 'avatar', bounds: '[30,360][150,480]' },
              { class: 'android.widget.TextView', text: 'Sara Ahmed', bounds: '[180,365][500,415]' },
              { class: 'android.widget.TextView', text: 'sara.ahmed99', bounds: '[180,425][500,465]' }
            ]
          },
          { class: 'android.widget.TextView', text: 'QUICK ADD', bounds: '[40,560][300,620]' },
          {
            class: 'android.view.ViewGroup',
            bounds: '[0,640][1080,800]',
            children: [{ class: 'android.widget.TextView', text: 'Should Not Touch', bounds: '[180,680][500,740]' }]
          }
        ]
      }
    ];

    const listRes = findRecentlyAddedCandidates(mockListLayout, 1080, 2400, new Set());
    expect(listRes.candidates).toHaveLength(1);
    expect(listRes.candidates[0].displayName).toBe('Sara Ahmed');
    expect(listRes.candidates[0].subtext).toBe('sara.ahmed99');
    expect(listRes.candidates[0].tapX).toBe(90);
    expect(listRes.candidates[0].tapY).toBe(420);

    const mockProfileLayout = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          {
            class: 'android.widget.ImageButton',
            'content-desc': 'Share',
            interactions: ['CLICKABLE'],
            bounds: '[830,110][920,200]'
          },
          {
            class: 'android.widget.ImageButton',
            'content-desc': 'More options',
            interactions: ['CLICKABLE'],
            bounds: '[940,110][1040,200]'
          },
          { class: 'android.widget.TextView', text: 'Sara Ahmed', bounds: '[200,520][880,590]' },
          { class: 'android.widget.TextView', text: 'sara.ahmed99', bounds: '[200,600][880,650]' },
          { class: 'android.widget.Button', text: 'SNAP', interactions: ['CLICKABLE'], bounds: '[350,820][730,920]' }
        ]
      }
    ];

    const profile = inspectProfilePage(mockProfileLayout, 1080, 2400);
    expect(profile.name).toBe('Sara Ahmed');
    expect(profile.username).toBe('sara.ahmed99');
    expect(profile.hasSnapButton).toBe(true);
    expect(profile.threeDotsTap).toEqual({ x: 990, y: 155 });

    const mockMenuLayout = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          { class: 'android.widget.TextView', text: 'ADDED', interactions: ['CLICKABLE'], bounds: '[100,1800][980,1920]' }
        ]
      }
    ];
    const addedBtn = findAddedMenuButton(mockMenuLayout, 2400);
    expect(addedBtn).toEqual({ x: 540, y: 1860, label: 'ADDED', isSwitchRow: false });

    const mockConfirmLayout = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          { class: 'android.widget.Button', text: 'YES', interactions: ['CLICKABLE'], bounds: '[200,1200][880,1320]' }
        ]
      }
    ];
    const yesBtn = findConfirmYesButton(mockConfirmLayout);
    expect(yesBtn).toEqual({ x: 540, y: 1260, label: 'YES' });
  });

  it('detects live Snapchat upp-* profile layout (snap-button, upp-menu-button, FOCUSABLE-only)', () => {
    const liveUppProfile = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          {
            class: 'android.view.View',
            'resource-id': 'upp-share-button',
            interactions: ['FOCUSABLE'],
            bounds: '[823,104][928,209]'
          },
          {
            class: 'android.view.View',
            'resource-id': 'upp-menu-button',
            interactions: ['FOCUSABLE'],
            bounds: '[950,104][1055,209]'
          },
          {
            class: 'android.widget.TextView',
            'resource-id': 'upp-display-name',
            text: 'Farjana',
            interactions: ['FOCUSABLE'],
            bounds: '[294,506][499,565]'
          },
          {
            class: 'android.widget.TextView',
            'resource-id': 'upp-username',
            text: 'fbn281',
            interactions: ['FOCUSABLE'],
            bounds: '[294,565][389,603]'
          },
          {
            class: 'android.widget.Button',
            'resource-id': 'snap-button',
            'content-desc': 'AddFriendButton.onRenderUpsells.Snap',
            interactions: ['FOCUSABLE'],
            bounds: '[44,692][1036,813]'
          }
        ]
      }
    ];

    const parsed = inspectProfilePage(liveUppProfile, 1080, 2400);
    expect(parsed.name).toBe('Farjana');
    expect(parsed.username).toBe('fbn281');
    expect(parsed.hasSnapButton).toBe(true);
    expect(parsed.threeDotsTap).toEqual({ x: 1003, y: 157 });

    const realMenu = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          {
            class: 'android.view.View',
            'resource-id': 'subscribe_with_switch',
            interactions: ['FOCUSABLE'],
            bounds: '[25,1344][1055,1490]'
          },
          {
            class: 'android.view.View',
            'resource-id': 'done',
            interactions: ['FOCUSABLE'],
            bounds: '[25,2100][1055,2229]'
          }
        ]
      }
    ];
    const switchBtn = findAddedMenuButton(realMenu, 2400);
    expect(switchBtn).toEqual({ x: 975, y: 1417, label: 'subscribe_with_switch', isSwitchRow: true });
    expect(findMenuDoneOrProfileClose(realMenu).doneTap).toEqual({ x: 540, y: 2165 });

    const emojiRowsLayout = [
      {
        type: 'APPLICATION',
        active: true,
        content: [
          { class: 'android.widget.TextView', text: 'Recently Added', bounds: '[365,134][714,213]' },
          { class: 'android.view.View', bounds: '[41,325][1039,463]', children: [{ class: 'javaClass', text: 'Alice', bounds: '[201,368][973,420]' }] },
          { class: 'android.view.View', bounds: '[41,463][1039,601]', children: [{ class: 'javaClass', text: '??', bounds: '[201,506][973,558]' }] },
          { class: 'android.view.View', bounds: '[41,601][1039,739]', children: [{ class: 'javaClass', text: 'Bob', bounds: '[201,644][973,696]' }] },
          { class: 'android.view.View', bounds: '[41,739][1039,877]', children: [{ class: 'javaClass', text: '??', bounds: '[201,782][973,834]' }] }
        ]
      }
    ];
    const emojiList = findRecentlyAddedCandidates(emojiRowsLayout, 1080, 2400, new Set());
    expect(emojiList.candidates).toHaveLength(4);
    expect(emojiList.candidates[1].key).not.toBe(emojiList.candidates[3].key);
  });

  it('serves recorder state and parses touchscreen getevent devices', async () => {
    const recRes = await invokeApp(app, { method: 'GET', url: '/api/android/recorder/state' });
    expect(recRes.status).toBe(200);
    const recBody = JSON.parse(recRes.text);
    expect(typeof recBody.recording).toBe('boolean');
    expect(Array.isArray(recBody.steps)).toBe(true);
    expect(Array.isArray(recBody.workflows)).toBe(true);

    const sampleGetevent = `
add device 4: /dev/input/event1
  name:     "NVTCapacitiveTouchScreen"
                ABS_MT_POSITION_X     : value 0, min 0, max 1079, fuzz 0, flat 0, resolution 0
                ABS_MT_POSITION_Y     : value 0, min 0, max 2399, fuzz 0, flat 0, resolution 0
`;
    const devs = parseGeteventTouchDevices(sampleGetevent);
    expect(devs).toHaveLength(1);
    expect(devs[0].path).toBe('/dev/input/event1');
    expect(scaleTouchCoord(540, 0, 1079, 1080)).toBe(540);
    expect(scaleTouchCoord(1200, 0, 2399, 2400)).toBe(1200);
  });

  it('builds sanitized batched adb shell sequences and fast UPP removal steps', () => {
    const batch = buildAndroidActionShellCommand([
      { type: 'tap', x: 1003, y: 157 },
      { type: 'sleepMs', ms: 430 },
      { type: 'key', keycode: 'KEYCODE_BACK' }
    ]);
    expect(batch.command).toBe('input tap 1003 157; sleep 0.43; input keyevent KEYCODE_BACK');
    expect(batch.totalSleepMs).toBe(430);
    expect(() => buildAndroidActionShellCommand([{ type: 'key', keycode: 'BAD_KEY' }])).toThrow();

    const stepsMenu = buildUppRemovalActionSteps({
      threeDotsTap: { x: 1003, y: 157 },
      addedBtn: { x: 975, y: 1417 },
      yesCoords: { x: 540, y: 1246 },
      closeProfileTap: { x: 88, y: 173 },
      doneBtn: { x: 540, y: 2165 },
      postYesMode: 'menu'
    });
    expect(stepsMenu.filter((s) => s.type === 'tap')).toHaveLength(5);

    const stepsProfile = buildUppRemovalActionSteps({
      threeDotsTap: { x: 1003, y: 157 },
      addedBtn: { x: 975, y: 1417 },
      yesCoords: { x: 540, y: 1246 },
      closeProfileTap: { x: 88, y: 173 },
      doneBtn: { x: 540, y: 2165 },
      postYesMode: 'profile'
    });
    expect(stepsProfile.filter((s) => s.type === 'tap')).toHaveLength(4);
  });

  it('serves /api/ios/status and parses WDA iOS Snapchat UI elements', async () => {
    const iosStatusRes = await invokeApp(app, { method: 'GET', url: '/api/ios/status' });
    expect(iosStatusRes.status).toBe(200);
    const iosBody = JSON.parse(iosStatusRes.text);
    expect(typeof iosBody.online).toBe('boolean');
    expect(typeof iosBody.wdaRunning).toBe('boolean');

    const sampleXml = `
      <XCUIElementTypeApplication name="Snapchat" x="0" y="0" width="428" height="926" visible="true" enabled="true">
        <XCUIElementTypeStaticText name="RECENT FRIENDS" label="RECENT FRIENDS" x="16" y="100" width="148" height="24" visible="true" enabled="true" />
        <XCUIElementTypeOther name="scu-friend-cell" x="16" y="130" width="396" height="68" visible="true" enabled="true">
          <XCUIElementTypeStaticText label="Farjana" x="78" y="142" width="120" height="20" visible="true" enabled="true" />
          <XCUIElementTypeStaticText label="fbn281" x="78" y="164" width="90" height="16" visible="true" enabled="true" />
        </XCUIElementTypeOther>
      </XCUIElementTypeApplication>
    `;
    const listNodes = parseWdaXmlSource(sampleXml);
    const iosList = findIosRecentlyAddedCandidates(listNodes, 428, 926, new Set());
    expect(iosList.hasRecentlyHeader).toBe(true);
    expect(iosList.candidates).toHaveLength(1);
    expect(iosList.candidates[0].displayName).toBe('Farjana');
    expect(iosList.candidates[0].subtext).toBe('fbn281');

    const batchIos = buildIosPointerActions([
      { type: 'tap', x: 185, y: 293 },
      { type: 'sleepMs', ms: 560 },
      { type: 'tap', x: 214, y: 480 }
    ]);
    expect(batchIos.pointerActions.some((a) => a.type === 'pause' && a.duration === 560)).toBe(true);
    expect(batchIos.pointerActions.filter((a) => a.type === 'pointerUp')).toHaveLength(2);

    const profileAddedXml = `
      <XCUIElementTypeApplication name="Snapchat" x="0" y="0" width="428" height="926" visible="true" enabled="true">
        <XCUIElementTypeOther name="upp-close-button" x="9" y="52" width="38" height="38" visible="true" enabled="true" />
        <XCUIElementTypeOther name="upp-menu-button" x="381" y="52" width="38" height="38" visible="true" enabled="true" />
        <XCUIElementTypeStaticText name="upp-display-name" label="♡ 𝓛𝓲𝓷𝓪 ♡" x="107" y="199" width="92" height="26" visible="true" enabled="true" />
        <XCUIElementTypeStaticText name="upp-username" label="prnc_riham" x="107" y="224" width="63" height="17" visible="true" enabled="true" />
        <XCUIElementTypeOther name="subscribe-button" x="16" y="270" width="338" height="45" visible="true" enabled="true">
          <XCUIElementTypeStaticText label="Added" x="175" y="282" width="48" height="20" visible="true" enabled="true" />
        </XCUIElementTypeOther>
      </XCUIElementTypeApplication>
    `;
    const iosProfile = inspectIosProfilePage(parseWdaXmlSource(profileAddedXml), 428, 926);
    expect(iosProfile.name).toBe('♡ 𝓛𝓲𝓷𝓪 ♡');
    expect(iosProfile.username).toBe('prnc_riham');
    expect(iosProfile.hasAddedButton).toBe(true);
    expect(iosProfile.addedProfileTap).toEqual({ x: 185, y: 293 });
    expect(iosProfile.threeDotsTap).toEqual({ x: 400, y: 71 });
    expect(iosProfile.closeProfileTap).toEqual({ x: 28, y: 71 });

    const profileRemovedXml = profileAddedXml.replace('label="Added"', 'label="Add"');
    expect(inspectIosProfilePage(parseWdaXmlSource(profileRemovedXml), 428, 926).hasAddedButton).toBe(false);

    const menuNodes = parseWdaXmlSource(`
      <XCUIElementTypeApplication name="Snapchat" x="0" y="0" width="428" height="926" visible="true" enabled="true">
        <XCUIElementTypeSwitch label="Added" value="1" x="340" y="540" width="52" height="32" visible="true" enabled="true" />
      </XCUIElementTypeApplication>
    `);
    expect(findIosAddedMenuButton(menuNodes, 926)?.isSwitchRow).toBe(true);

    const confirmNodes = parseWdaXmlSource(`
      <XCUIElementTypeApplication name="Snapchat" x="0" y="0" width="428" height="926" visible="true" enabled="true">
        <XCUIElementTypeStaticText label="Remove" x="120" y="400" width="180" height="24" visible="true" enabled="true" />
        <XCUIElementTypeButton label="Yes" x="40" y="470" width="348" height="48" visible="true" enabled="true" />
      </XCUIElementTypeApplication>
    `);
    expect(findIosConfirmYesButton(confirmNodes)?.label).toBe('Yes');
  }, 15000);

  it('classifies Android Snapchat screens accurately for smart recovery', () => {
    const wrap = (content) => [{ type: 'APPLICATION', active: true, content }];

    expect(
      classifyAndroidSnapchatScreen(
        wrap([{ class: 'android.widget.TextView', text: 'RECENTLY ADDED', bounds: '[40,180][500,240]' }]),
        1080,
        2400
      ).screen
    ).toBe('recent_friends');

    const modal = classifyAndroidSnapchatScreen(
      wrap([
        { class: 'android.widget.Button', text: 'Remove Friend', bounds: '[200,1200][880,1300]' },
        { class: 'android.widget.Button', text: 'Cancel', bounds: '[200,1350][880,1450]' }
      ]),
      1080,
      2400
    );
    expect(modal.screen).toBe('confirm_modal');
    expect(modal.tapTarget).toEqual({ x: 540, y: 1400 });

    const addFriends = classifyAndroidSnapchatScreen(
      wrap([
        { class: 'android.widget.TextView', text: 'Add Friends', bounds: '[300,100][780,180]' },
        { class: 'android.widget.ImageButton', 'content-desc': 'More options', bounds: '[940,100][1040,190]' }
      ]),
      1080,
      2400
    );
    expect(addFriends.screen).toBe('add_friends');
    expect(addFriends.tapTarget).toEqual({ x: 990, y: 145 });

    const chatList = classifyAndroidSnapchatScreen(
      wrap([
        { class: 'android.widget.TextView', text: 'Chat', bounds: '[460,100][620,180]' },
        { class: 'android.widget.ImageButton', 'resource-id': 'add_friends_button', bounds: '[830,100][930,190]' }
      ]),
      1080,
      2400
    );
    expect(chatList.screen).toBe('chat_list');
    expect(chatList.tapTarget).toEqual({ x: 880, y: 145 });

    const otherTab = classifyAndroidSnapchatScreen(
      wrap([{ class: 'android.widget.FrameLayout', 'resource-id': 'ngs_chat_tab', bounds: '[220,2180][420,2320]' }]),
      1080,
      2400
    );
    expect(otherTab.screen).toBe('other_tab');
    expect(otherTab.tapTarget).toEqual({ x: 320, y: 2250 });
  });

  it('parses WhatsApp phone+name contacts and replaces {name}/{الاسم} placeholders', () => {
    const contacts = parseWhatsAppContacts('+21300000000,sal bennacer\n+213540010967\n');
    expect(contacts).toEqual([
      { phone: '21300000000', name: 'sal bennacer' },
      { phone: '213540010967', name: '' }
    ]);
    expect(renderWhatsAppMessage('مرحباً {name}، عرض خاص لك', contacts[0].name)).toBe(
      'مرحباً sal bennacer، عرض خاص لك'
    );
    expect(renderWhatsAppMessage('أهلاً {الاسم}!', contacts[0].name)).toBe('أهلاً sal bennacer!');
    expect(renderWhatsAppMessage('مرحباً {name} أهلاً', contacts[1].name)).toBe('مرحباً أهلاً');
  });

  it('parses adb mdns services for wireless debugging connect & pairing endpoints', () => {
    const sample = [
      'List of discovered mdns services',
      'adb-ca11cc87-nHOcVN\t_adb-tls-connect._tcp\t192.168.1.4:38473',
      'studio-pair-123\t_adb-tls-pairing._tcp\t192.168.1.4:41223'
    ].join('\n');
    expect(parseAdbMdnsServices(sample)).toEqual([
      {
        name: 'adb-ca11cc87-nHOcVN',
        service: '_adb-tls-connect._tcp',
        type: 'connect',
        address: '192.168.1.4:38473'
      },
      {
        name: 'studio-pair-123',
        service: '_adb-tls-pairing._tcp',
        type: 'pairing',
        address: '192.168.1.4:41223'
      }
    ]);
  });
});

