import './ui/styles.css';
import { SCENARIOS, type ScenarioId } from './core/sim/scenarios';
import { playBoot } from './ui/boot';
import { KabinApp } from './ui/KabinApp';
import { Shell } from './ui/Shell';
import type { ScreenId } from './ui/screens/types';

/**
 * Adres seçenekleri (geliştirme/test):
 *   ?skipboot          açılış animasyonunu atla
 *   ?scenario=highway  simülasyon senaryosu (idle, city, highway, mixed, overheat)
 *   ?screen=vehicle    açılış ekranı
 *   ?sim               simülasyon panelini açık başlat
 *   ?theme=day|night   temayı zorla
 *   ?source=sim        Android kabuğunda bile simülasyon verisi kullan
 */
const params = new URLSearchParams(location.search);
const scenarioParam = params.get('scenario');
const scenario = scenarioParam && scenarioParam in SCENARIOS ? (scenarioParam as ScenarioId) : undefined;

const app = new KabinApp({ scenario, forceSim: params.get('source') === 'sim' });
const themeParam = params.get('theme');
if (themeParam === 'day' || themeParam === 'night') app.settings = { ...app.settings, theme: themeParam };

const mount = document.getElementById('app')!;
const shell = new Shell(app, mount);
shell.go((params.get('screen') as ScreenId | null) ?? 'home');
app.start();
void playBoot(document.body, app.settings.reduceMotion);

// Geliştirici konsolu için
(window as unknown as { kabin: unknown }).kabin = { app, shell };
