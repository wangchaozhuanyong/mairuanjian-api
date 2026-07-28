#!/usr/bin/env node

let stdin = '';

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  stdin += chunk;
});
process.stdin.on('end', () => {
  const payload = JSON.parse(stdin || '{}');
  if (!payload.contractCheck || payload.taskType !== 'check_balance') {
    process.stdout.write(
      JSON.stringify({
        status: 'failed',
        message: 'fixture only supports check_balance contract checks',
        errorCode: 'fixture_contract_only',
        resultPayload: {}
      })
    );
    return;
  }

  process.stdout.write(
    JSON.stringify({
      status: 'success',
      message: 'balance contract fixture ok',
      errorCode: null,
      resultPayload: {
        balance: '12.34',
        currency: payload.appleAccount?.currency ?? 'USD',
        applePageEvidence: {
          pageUrl: 'https://account.apple.com/billing',
          pageTitle: 'Apple Account Balance',
          checkedAt: new Date().toISOString(),
          pageSummary: 'Balance page loaded from Apple official page'
        },
        fixture: true
      }
    })
  );
});
