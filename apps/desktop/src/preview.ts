import type { PreviewFixture } from '@/preview-backend';
import { installPreviewBackend } from '@/preview-backend';

async function startPreview() {
  const res = await fetch('/__preview/fixture.json?name=synthetic');
  if (!res.ok) {
    throw new Error(`Could not load synthetic preview fixture (${res.status})`);
  }
  const fixture: PreviewFixture = await res.json();
  installPreviewBackend({ fixture });
  await import('@/main');
}

void startPreview();
