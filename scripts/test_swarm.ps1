# test_swarm.ps1 — Fault Tolerance & Proof Verification

$ErrorActionPreference = "Stop"

Write-Host "🚀 Starting SWARM-CODER Universal..." -ForegroundColor Cyan
docker-compose -f docker-compose.unified.yml up -d

Write-Host "⏳ Waiting for agents to connect (10s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

Write-Host "📝 Submitting test task: 'Analyze the performance of leaderless consensus'..." -ForegroundColor Cyan
# Submitting a task to the Swarm API
Invoke-RestMethod -Method Post -Uri "http://localhost:3013/api/tasks" `
  -Headers @{ "Content-Type" = "application/json"; "X-Agent-ID" = "test-client" } `
  -Body (@{
    task = "Analyze the performance of leaderless consensus"
    taskType = "coding"
    priority = "high"
  } | ConvertTo-Json)

Write-Host "⚡ Killing agent-gamma to test fault tolerance..." -ForegroundColor Red
docker kill swarm-coder-universal-agent-gamma-1

Write-Host "⏳ Waiting for redistribution and completion (15s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 15

Write-Host "🔍 Verifying Proof of Coordination in poc_log.jsonl..." -ForegroundColor Cyan
if (Test-Path "poc_log.jsonl") {
    $lastLine = Get-Content "poc_log.jsonl" -Tail 1 | ConvertFrom-Json
    $sigCount = $lastLine.signatures.Count
    Write-Host "✅ Signatures found: $sigCount" -ForegroundColor Green
    
    if ($sigCount -ge 3) {
        Write-Host "🌟 PASS: Task completed with $sigCount signatures despite node failure." -ForegroundColor Green
    } else {
        Write-Host "❌ FAIL: Insufficient signatures ($sigCount). Expected >= 3." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "❌ FAIL: poc_log.jsonl not found." -ForegroundColor Red
    exit 1
}

Write-Host "🧹 Cleaning up..." -ForegroundColor Yellow
docker-compose -f docker-compose.unified.yml down
