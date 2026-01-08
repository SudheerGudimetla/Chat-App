import React from 'react';

export default function TokenPreview() {
  return (
    <div style={{ padding: 20 }}>
      <h2>Design Tokens Preview</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-primary)', color: '#fff' }}>
          <strong>--color-primary</strong>
          <div>#2563EB</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-accent)', color: '#fff' }}>
          <strong>--color-accent</strong>
          <div>#0EA5E9</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-bg)', color: 'var(--color-text-main)', border: '1px solid var(--color-border)' }}>
          <strong>--color-bg</strong>
          <div>#FBFBFB</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-chat-surface)', color: 'var(--color-text-main)', border: '1px solid var(--color-border)' }}>
          <strong>--color-chat-surface</strong>
          <div>#FFFFFF</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-bubble-self)', color: 'var(--color-text-main)', border: '1px solid var(--color-border)' }}>
          <strong>--color-bubble-self</strong>
          <div>#DCF8C6</div>
        </div>
        <div style={{ padding: 12, borderRadius: 8, background: 'var(--color-bubble-other)', color: 'var(--color-text-main)', border: '1px solid var(--color-border)' }}>
          <strong>--color-bubble-other</strong>
          <div>#F1F3F5</div>
        </div>
      </div>
    </div>
  );
}
