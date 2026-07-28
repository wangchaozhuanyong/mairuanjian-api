#!/usr/bin/env node

let input = '';
const supportedTaskTypes = [
  'topup',
  'cancel_subscription',
  'change_phone',
  'change_security',
  'check_renewal'
];

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  input += chunk;
});
process.stdin.on('end', () => {
  const payload = JSON.parse(input || '{}');
  if (!payload.contractCheck) {
    console.error('fixture only supports contractCheck=true');
    process.exitCode = 2;
    return;
  }
  if (!supportedTaskTypes.includes(payload.taskType)) {
    process.stdout.write(
      JSON.stringify({
        status: 'failed',
        message: `unsupported taskType: ${payload.taskType}`,
        errorCode: 'unsupported_task_type',
        resultPayload: {
          contractCheck: true,
          receivedTaskType: payload.taskType,
          supportedTaskTypes
        }
      })
    );
    return;
  }

  process.stdout.write(
    JSON.stringify({
      status: 'success',
      message: 'contract fixture accepted synthetic input',
      errorCode: null,
      resultPayload: {
        contractCheck: true,
        receivedTaskType: payload.taskType,
        supportedTaskTypes,
        applePageEvidence: {
          actionType: payload.taskType,
          pageUrl: `https://account.apple.com/contract-check/${payload.taskType}`,
          pageTitle: 'Apple action contract fixture',
          completedAt: '2026-06-18T00:00:00.000Z',
          evidenceSummary: 'Synthetic contract fixture result; not a production Apple action',
          resultState: 'contract_check'
        }
      }
    })
  );
});
