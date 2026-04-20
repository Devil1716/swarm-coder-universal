# test_swarm.ps1 — Fault Tolerance & Proof Verification

$ErrorActionPreference = "Stop"

Write-Host "Starting SWARM-CODER Universal..." -ForegroundColor Cyan
docker-compose -f docker-compose.unified.yml up -d

Write-Host "Waiting for agents to connect (10s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 10

Write-Host "Submitting test task..." -ForegroundColor Cyan
# Submitting a task to the Swarm API
Invoke-RestMethod -Method Post -Uri "http://localhost:3013/v1/swarm/task" `
  -Headers @{ 
    "Content-Type" = "application/json"
    "Authorization" = "Bearer swarm_secret_key_2026"
  } `
  -Body (@{
    agent_id = "test-client"
    type = "task"
    job_id = "test_job_123"
    payload = @{
        task = "Analyze the performance of leaderless consensus"
    }
  } | ConvertTo-Json)

Write-Host "Killing agent-gamma to test fault tolerance..." -ForegroundColor Red
docker kill swarm-coder-universal-agent-gamma-1

Write-Host "Waiting for redistribution and completion (15s)..." -ForegroundColor Yellow
Start-Sleep -Seconds 15

Write-Host "Verifying Proof of Coordination in poc_log.jsonl..." -ForegroundColor Cyan
# Since we are using shared volumes, poc_log.jsonl might be inside the container or shared dir.
# In our docker-compose, it's poc-data:/app/poc
# Let's check the local volume path if possible, or exec into a container.
$proof = docker exec swarm-coder-universal-api-1 cat /app/poc/poc_log.jsonl | Select-Object -Last 1 | ConvertFrom-Json

if ($proof) {
    $sigCount = $proof.signatures.Count
    Write-Host "Signatures found: $sigCount" -ForegroundColor Green
    
    if ($sigCount -ge 3) {
        Write-Host "PASS: Task completed with $sigCount signatures despite node failure." -ForegroundColor Green
    } else {
        Write-Host "FAIL: Insufficient signatures ($sigCount). Expected >= 3." -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "FAIL: Proof not found." -ForegroundColor Red
    exit 1
}

Write-Host "Cleaning up..." -ForegroundColor Yellow
docker-compose -f docker-compose.unified.yml down
