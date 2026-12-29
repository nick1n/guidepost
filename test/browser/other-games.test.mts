import { runBrowser } from "./support/harness.mts";

const visibleCards = "[...document.querySelectorAll('main section')].filter(card => card.checkVisibility())";
const visibleSheets = "[...document.querySelectorAll('main .sheet')].filter(sheet => sheet.checkVisibility())";
const screenHeadings = [
  "Game Setup",
  "Legacy Effects (p. 10)",
  "Legend of Symbols",
  "Game Round",
  "Vote of the Council (p. 16)",
  "Dilemma Resolution (p. 23)",
  "End of the Game (p. 30)",
  "Campaign Score (p. 33)",
];
const personalCardSheets = [
  Array(4).fill("Legend of Symbols"),
  Array(4).fill("Campaign Score"),
  Array(4).fill("Vote of the Council"),
  Array(4).fill("End of the Game"),
];
const fivePlayerSheets = [
  ...personalCardSheets,
  ["Legend of Symbols", "Vote of the Council", "Game Round", "Dilemma Resolution"],
  ["End of the Game", "Campaign Score", "Legacy Effects", "Game Setup"],
];
const sharedCardSheet = ["Game Round", "Game Setup", "Dilemma Resolution", "Legacy Effects"];
const fewerPlayerSheets = [...personalCardSheets, sharedCardSheet];
const browserPrintSheets = [...fivePlayerSheets, sharedCardSheet];
const printFive = "Print cards for 5 players";
const printFewer = "Print cards for 4 or fewer";

await runBrowser(
  {
    name: "other-games",
    diagnostics: `({path: location.pathname, text: document.body.innerText, cards: ${visibleCards}.map(card => ({
      title: card.querySelector('h2')?.innerText, width: card.clientWidth, scrollWidth: card.scrollWidth,
      height: card.clientHeight, scrollHeight: card.scrollHeight,
    }))})`,
  },
  async ({
    base,
    send,
    waitFor,
    evaluate,
    viewport,
    assert,
    saveScreenshot,
    frames,
    settle,
    key,
    activate,
    activateMenuButton,
    menuButton,
  }) => {
    const menu = "dialog[data-swipe-ignore]";
    const openMenu = async () => {
      await activate("Open menu");
      await waitFor(`document.querySelector('${menu}')?.open`);
      await settle(`${menu} .sheet`, false);
    };
    const menuClosed = `!document.querySelector('${menu}')?.open && getComputedStyle(document.documentElement).overflow !== 'hidden'`;
    await viewport(390, 844);
    await send("Page.navigate", { url: base.href });
    await waitFor("document.querySelector('.landing.is-ready')");
    await settle(".landing nav");
    await evaluate(`document.querySelector('a[href$="/kings-dilemma/reference-cards"]').click()`);
    await waitFor(`${visibleCards}.length === 8`);
    const headings = await evaluate<string[]>(
      `${visibleCards}.map(card => card.querySelector('h2').innerText.replace(/\\s+/g, ' ').trim())`,
    );
    assert(JSON.stringify(headings) === JSON.stringify(screenHeadings), "The eight reference cards appear once in screen order");
    assert(await evaluate("!document.querySelector('main .sheet')"), "The screen loads without hidden print sheets");
    await waitFor("[...document.querySelectorAll('main img')].every(img => !img.checkVisibility() || img.naturalWidth)");
    await saveScreenshot("cards.png");
    await openMenu();
    for (const [label, sheets] of [
      [printFive, fivePlayerSheets],
      [printFewer, fewerPlayerSheets],
    ] as const) {
      const row = menuButton(label);
      assert(
        await evaluate(`${row}?.checkVisibility() && ${row}.innerText.includes('${sheets.length} pages.')`),
        `${label} shows the correct page count in the drawer`,
      );
    }
    await saveScreenshot("cards-menu.png");
    await activate("Close menu");
    await waitFor(menuClosed);
    await evaluate("window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })");
    await frames();
    assert(
      await evaluate(`(() => {
        const lastCard = ${visibleCards}.at(-1);
        const bottom = lastCard.getBoundingClientRect().bottom;
        return Math.abs(bottom - lastCard.closest('main').getBoundingClientRect().bottom) < 1 &&
          bottom <= document.querySelector('button[aria-label="Open menu"]').getBoundingClientRect().top &&
          ![...document.querySelectorAll('button')].some(button => button.textContent.trim().startsWith('Print cards') && !button.closest('${menu}'));
      })()`),
      "The last card ends above the menu with no trailing card background or standalone print action",
    );
    await saveScreenshot("cards-bottom.png");
    const toggle = `${visibleCards}.map(card => card.querySelector('h2 button')).find(Boolean)`;
    assert(await evaluate(`${toggle}.getAttribute('aria-expanded') === 'false'`), "Game Setup is collapsed initially");
    await evaluate(`${toggle}.focus()`);
    await key("Enter");
    assert(await evaluate(`${toggle}.getAttribute('aria-expanded') === 'true'`), "Enter opens Game Setup from the keyboard");
    await key("Enter");
    assert(await evaluate(`${toggle}.getAttribute('aria-expanded') === 'false'`), "Enter closes Game Setup from the keyboard");
    await viewport(600, 900, false);
    await frames();
    assert(
      await evaluate(`(() => {
        const rows = [...document.querySelectorAll('.screen-only .vote-card .step')];
        return rows.length === 2 && rows.every(row =>
          row.offsetHeight <= parseFloat(getComputedStyle(row).lineHeight) + 1 && row.scrollWidth <= row.clientWidth);
      })()`),
      "Both voting exceptions fit on one line each with a desktop scrollbar",
    );
    for (const width of [320, 1280]) {
      await viewport(width);
      await frames();
      assert(
        await evaluate(
          `${visibleCards}.every((card,i,cards) => !i || card.getBoundingClientRect().top >= cards[i-1].getBoundingClientRect().bottom) && document.documentElement.scrollWidth <= innerWidth`,
        ),
        `Cards form a single column at ${width}px`,
      );
      assert(
        await evaluate(`(() => {
          const availableWidth = document.documentElement.clientWidth;
          const expectedWidth = Math.min(availableWidth, 1000);
          const expectedLeft = (availableWidth - expectedWidth) / 2;
          return ${visibleCards}.every(card => {
            const bounds = card.getBoundingClientRect();
            return Math.abs(bounds.width - expectedWidth) <= 1 && Math.abs(bounds.left - expectedLeft) <= 1;
          });
        })()`),
        `Cards fill the available width up to 1000px and remain centered at ${width}px`,
      );
    }
    await saveScreenshot("cards-wide.png");
    const legend = `${visibleCards}.find(card => card.querySelector('h2')?.innerText.trim() === 'Legend of Symbols')`;
    const legendToggle = `${legend}.querySelector('h2 button')`;
    const symbolsVisible = `${legend}.querySelector('.symbols')?.checkVisibility()`;
    assert(
      await evaluate(`(() => {
        const button = ${legendToggle};
        return button.getAttribute('aria-expanded') === 'true' &&
          Math.abs(button.getBoundingClientRect().width - button.closest('h2').getBoundingClientRect().width) < 1 &&
          ${symbolsVisible};
      })()`),
      "Legend of Symbols starts expanded with a full-width heading button",
    );
    await evaluate(`${legendToggle}.click()`);
    assert(
      await evaluate(`${legendToggle}.getAttribute('aria-expanded') === 'false' && !${symbolsVisible}`),
      "Clicking the legend heading hides the symbols",
    );
    await evaluate(`${legendToggle}.focus()`);
    await key("Enter");
    assert(await evaluate(`${legendToggle}.getAttribute('aria-expanded') === 'true' && ${symbolsVisible}`), "Enter reopens the legend");
    await key("Enter");
    assert(await evaluate(`!${symbolsVisible}`), "The legend is collapsed before printing");
    const screenCopy = new Set<string>();
    const normalizeCopy = (text: string) => text.replace(/\s+/g, "");
    for (const [index, title] of screenHeadings.entries()) {
      const card = `${visibleCards}[${index}]`;
      const button = `${card}.querySelector('h2 button')`;
      const expanded = `${button}.getAttribute('aria-expanded') === 'true'`;
      const body = `${card}.querySelector(':scope > div')`;
      await evaluate(`if (${expanded}) ${button}.click()`);
      await evaluate(`${button}.click()`);
      assert(await evaluate(`${expanded} && ${body}?.checkVisibility()`), `${title} shows its body when expanded`);
      let text = await evaluate<string>(`${card}.innerText`);
      // The printed player legend leaves out three symbols.
      if (title === "Legend of Symbols") text = text.replace(/^(Leader|Moderator|House Achievements)$/gm, "");
      screenCopy.add(normalizeCopy(text));
      await evaluate(`${button}.click()`);
      assert(
        await evaluate(`
          ${button}.getAttribute('aria-expanded') === 'false' &&
          !${body} &&
          ${card}.innerText.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(title)}
        `),
        `${title} shows only its heading when collapsed`,
      );
    }
    await evaluate("window.scrollTo(0,0)");
    await frames();
    await saveScreenshot("cards-collapsed.png");
    await send("Emulation.setEmulatedMedia", { media: "print" });
    await waitFor("[...document.querySelectorAll('main img')].every(img => !img.checkVisibility() || img.naturalWidth)");
    assert(
      await evaluate(`(() => {
        const page = getComputedStyle(document.querySelector('main')).page;
        const pageRule = [...document.styleSheets].filter(sheet => !sheet.href || new URL(sheet.href).origin === location.origin).flatMap(sheet => [...sheet.cssRules]).find(
          rule => rule instanceof CSSPageRule && rule.selectorText === page,
        );
        return pageRule && ['top', 'right', 'bottom', 'left'].every(side => parseFloat(pageRule.style.getPropertyValue('margin-' + side)) === 0);
      })()`),
      "The printed sheets have zero page margins on all sides",
    );
    // Emulating print CSS alone doesn't fire the browser's print events.
    const beginPrint = () => evaluate("window.dispatchEvent(new Event('beforeprint'))");
    const endPrint = () => evaluate("window.dispatchEvent(new Event('afterprint'))");
    const checkPrintSheets = async (mode: string, printHeadings: string[][], selectPrintMode?: () => Promise<void>) => {
      for (const [paper, paperWidth, paperHeight] of [
        ["Letter", 8.5, 11],
        ["A4", 8.27, 11.69],
      ] as const) {
        await selectPrintMode?.();
        await beginPrint();
        await waitFor("[...document.querySelectorAll('main img')].every(img => !img.checkVisibility() || img.naturalWidth)");
        await viewport(Math.round(paperWidth * 96), Math.round(paperHeight * 96), false);
        await frames();
        if (!selectPrintMode) await saveScreenshot(`print-${paper}.png`);
        const printedCopy = await evaluate<string[]>(`${visibleCards}.map(card => card.innerText)`);
        const mismatches = printedCopy.filter((text) => !screenCopy.has(normalizeCopy(text))).map((text) => text.split("\n")[0]);
        assert(!mismatches.length, `${mode} matches the screen wording on ${paper}. Mismatches: ${mismatches.join(", ")}`);
        assert(
          await evaluate(`(() => {
          const sheets = ${visibleSheets};
          const headings = ${JSON.stringify(printHeadings)};
          const images = card => [...card.querySelectorAll('img')].map(img => img.currentSrc).join(' ');
          const close = (actual, expected) => Math.abs(actual - expected) < 1;
          const gap = 2;
          return sheets.length === headings.length && ${visibleCards}.length === headings.length * 4 && sheets.every((sheet, index) => {
            const box = sheet.getBoundingClientRect();
            const cards = [...sheet.querySelectorAll('section')].filter(card => card.checkVisibility());
            const cardBoxes = cards.map(card => card.getBoundingClientRect());
            const cardWidth = (box.width - gap) / 2;
            const cardHeight = (box.height - gap) / 2;
            return close(box.left, 0) && close(box.top, index * innerHeight) &&
              close(box.width, document.documentElement.clientWidth) && close(box.height, innerHeight) &&
              getComputedStyle(sheet).backgroundColor === 'rgb(255, 255, 255)' &&
              cards.length === 4 && cards.every((card, i) => {
                const bounds = cardBoxes[i];
                const column = i % 2;
                const row = Math.floor(i / 2);
                const heading = card.querySelector('h2').innerText.replace(/\\s+/g, ' ').trim();
                return heading.startsWith(headings[index][i]) &&
                  (index >= ${personalCardSheets.length} || (card.innerText === cards[0].innerText && images(card) === images(cards[0]))) &&
                  card.querySelector(':scope > div').offsetHeight > 0 &&
                  card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1 &&
                  close(bounds.left, box.left + column * (cardWidth + gap)) &&
                  close(bounds.top, box.top + row * (cardHeight + gap)) &&
                  close(bounds.width, cardWidth) && close(bounds.height, cardHeight) &&
                  (!column || bounds.left - cardBoxes[i - 1].right === gap) &&
                  (!row || bounds.top - cardBoxes[i - 2].bottom === gap);
              });
          });
        })()`),
          `${mode} fills ${printHeadings.length} ${paper} sheets in the expected order in two-by-two grids with 2px white gaps and no overflow`,
        );
        const cardFill = await evaluate<{ title: string; filled: number }[]>(`${visibleCards}.map(card => {
        const bounds = card.getBoundingClientRect();
        const style = getComputedStyle(card);
        const innerTop = bounds.top + parseFloat(style.borderTopWidth);
        const innerBottom = bounds.bottom - parseFloat(style.borderBottomWidth);
        const body = card.lastElementChild;
        const lastItem = body.lastElementChild ?? body;
        const filled = (lastItem.getBoundingClientRect().bottom - innerTop) / (innerBottom - innerTop);
        return { title: card.querySelector('h2').innerText.replace(/\\s+/g, ' ').trim(), filled };
      })`);
        const cardsOutsideFill = cardFill.filter(({ filled }) => filled < 0.94 || filled > 1);
        assert(
          cardsOutsideFill.length === 0,
          `${mode} card content fills 94% to 100% of the available height on ${paper}: ${JSON.stringify(cardsOutsideFill)}`,
        );
        // Start a real browser print with no sheets mounted for the default layout.
        if (!selectPrintMode) await endPrint();
        const { data } = await send("Page.printToPDF", { paperWidth, paperHeight, preferCSSPageSize: true });
        await waitFor("!document.querySelector('main .sheet')");
        const pdf = Buffer.from(String(data), "base64").toString("latin1");
        const sheets = [...pdf.matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
        assert(
          sheets.length === printHeadings.length && sheets.every(([, width, height]) => Number(width) < Number(height)),
          `${mode} produces ${printHeadings.length} portrait sheets on ${paper} paper`,
        );
      }
    };
    await checkPrintSheets("Browser print", browserPrintSheets);
    // Printer drivers can reserve different amounts of space on each edge.
    await beginPrint();
    await waitFor(`${visibleCards}.length === ${browserPrintSheets.length * 4} &&
      [...document.querySelectorAll('main .sheet img')].every(img => img.naturalWidth)`);
    for (const [width, height] of [
      [792, 996],
      [768, 1008],
      [746, 1075],
    ] as const) {
      await viewport(width, height, false);
      await frames();
      const overflow = await evaluate<string[]>(`${visibleCards}
        .filter(card => card.scrollHeight > card.clientHeight + 1 || card.scrollWidth > card.clientWidth + 1)
        .map(card => card.querySelector('h2').innerText)`);
      assert(!overflow.length, `Cards fit the ${width}x${height} printable area. Overflow: ${overflow.join(", ")}`);
      assert(
        await evaluate(`(() => {
          const row = document.querySelector('main .sheet .storylines');
          return row.offsetHeight <= parseFloat(getComputedStyle(row).lineHeight) + 1;
        })()`),
        `The Storylines instruction fits on one line at ${width}x${height}`,
      );
    }
    await endPrint();
    await evaluate(`(() => {
      const print = window.print;
      window.printCalls = 0;
      window.print = () => {
        window.printCalls++;
        window.printReady = ${menuClosed} && document.querySelectorAll('main .sheet').length;
      };
      window.restorePrint = () => {
        window.print = print;
        delete window.printCalls;
        delete window.printReady;
        delete window.restorePrint;
      };
    })()`);
    let printCalls = 0;
    const selectPrintMode = async (label: string, pages: number) => {
      await send("Emulation.setEmulatedMedia", { media: "screen" });
      await viewport(390, 844);
      await openMenu();
      await activateMenuButton(label);
      await waitFor(`window.printCalls > ${printCalls} && ${menuClosed}`);
      printCalls++;
      assert(await evaluate(`window.printCalls === ${printCalls}`), `${label} calls window.print once and closes the drawer`);
      assert(await evaluate(`window.printReady === ${pages}`), `${label} has all sheets ready and scrolling unlocked when print begins`);
      await send("Emulation.setEmulatedMedia", { media: "print" });
    };
    try {
      await checkPrintSheets(printFive, fivePlayerSheets, () => selectPrintMode(printFive, fivePlayerSheets.length));
      await checkPrintSheets(printFewer, fewerPlayerSheets, () => selectPrintMode(printFewer, fewerPlayerSheets.length));
      await selectPrintMode(printFewer, fewerPlayerSheets.length);
      await waitFor(`${visibleSheets}.length === ${fewerPlayerSheets.length}`);
      await endPrint();
      await beginPrint();
      await waitFor(`${visibleSheets}.length === ${browserPrintSheets.length}`);
      assert(await evaluate(`${visibleCards}.length === ${browserPrintSheets.length * 4}`), "The next browser print includes all 28 cards");
      await endPrint();
    } finally {
      await evaluate("window.restorePrint()");
    }
    await send("Emulation.setEmulatedMedia", { media: "screen", features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    // Use the real print call too. Chrome restricts DOM creation during its synchronous beforeprint event.
    await openMenu();
    await evaluate(`window.addEventListener('beforeprint', () => {
      window.previewPages = document.querySelectorAll('main .sheet').length;
    }, { once: true })`);
    await activateMenuButton(printFive);
    await waitFor("window.previewPages !== undefined");
    assert(
      await evaluate(`window.previewPages === ${fivePlayerSheets.length} && ${menuClosed}`),
      "Chrome starts preview with six sheets and the drawer closed",
    );
    // Headless Chrome has no preview dialog to dismiss.
    await endPrint();
    await waitFor(`!document.querySelector('main .sheet') && ${visibleCards}.length === 8`);
    await evaluate(`${legendToggle}.click()`);
    assert(await evaluate(symbolsVisible), "The reference cards remain interactive after closing preview");
    await openMenu();
    await activate("Close menu");
    await waitFor(menuClosed);
    await evaluate("history.back()");
    await waitFor("document.querySelector('.landing.is-ready')");
    await evaluate(`document.querySelector('a[href$="/heat/legends"]').click()`);
    await waitFor(
      "document.querySelector('main button')?.innerText === 'Shuffle' && document.querySelector('main img')?.naturalWidth === 15220",
    );
    await viewport(390, 844);
    await frames();
    await openMenu();
    assert(await evaluate(`!${menuButton("Print cards")}`), "The Heat drawer omits Print cards after navigating away");
    await activate("Close menu");
    await waitFor(menuClosed);
    await saveScreenshot("legends-start.png");
    const tap = async (x: number, y: number) => {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await frames();
    };
    await tap(195, 660);
    await tap(195, 175);
    const current = "document.querySelector('main img:not([hidden])')";
    await waitFor(current + "?.naturalWidth");
    const cardStatus = "document.querySelector('main [role=status]')?.textContent.trim()";
    const timer = "document.querySelector('main [role=timer]')?.textContent.trim()";
    assert(await evaluate(`${cardStatus} === 'Card 1 of 10'`), "The first draw announces Card 1 of 10");
    const cardFits = `(() => {
      const box = ${current}.getBoundingClientRect();
      return box.width>0 && box.height>0 && box.left>=0 && box.top>=0 && box.right<=innerWidth && box.bottom<=innerHeight;
    })()`;
    assert(await evaluate(cardFits), "The entire rotated card fits on a phone");
    await saveScreenshot("legends-portrait.png");
    const frame = `getComputedStyle(${current}).objectPosition`;
    const first = await evaluate<string>(frame);
    await waitFor(`${timer} && ${timer} !== '0s'`);
    await tap(195, 175);
    assert((await evaluate(frame)) !== first && (await evaluate(`${timer} === '0s'`)), "Drawing changes cards and resets the timer");
    await tap(195, 660);
    assert((await evaluate(frame)) === first, "Prev restores the previous card");
    assert(await evaluate(`${cardStatus} === 'Card 1 of 10'`), "Prev announces Card 1 of 10");
    await viewport(1280, 800);
    await frames();
    assert(await evaluate(cardFits), "The entire card fits on desktop");
    await saveScreenshot("legends-wide.png");
    const descriptions = [await evaluate<string>(current + ".alt")];
    const seen = new Set([first]);
    for (let i = 1; i < 10; i++) {
      await tap(960, 400);
      seen.add(await evaluate<string>(frame));
      descriptions.push(await evaluate<string>(current + ".alt"));
    }
    const diamondsBySpeed = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3];
    assert(
      new Set(descriptions).size === 10 &&
        descriptions.every((description) => {
          const helmets = [...description.matchAll(/\b(\w+) (1\d), diamond (\d)\b/g)];
          return (
            helmets.length === 10 &&
            new Set(helmets.map(([, color]) => color)).size === 10 &&
            helmets.every(([, , speed, diamond], i) => Number(speed) === 10 + i && Number(diamond) === diamondsBySpeed[i])
          );
        }),
      "Each Legends card describes ten distinct helmets, their speeds and diamonds",
    );
    assert(
      seen.size === 10 && (await evaluate("document.querySelector('main button:last-child').innerText === 'End'")),
      "All ten Legends cards appear once before End",
    );
    assert(await evaluate(`${cardStatus} === 'Card 10 of 10'`), "The last draw announces Card 10 of 10");
    await tap(960, 400);
    assert(
      await evaluate(`document.querySelector('main button').innerText === 'Shuffle' && ${cardStatus} === ''`),
      "End returns to the start and clears the card position",
    );
  },
);
