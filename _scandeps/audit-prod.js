const fs=require('fs');
const path=require('path');
const root='specs/step-definitions';
const dirs=['game-resolution','ws','duel-lifecycle','matchmaking','events','shared','monitoring-reliability','auth'];
for(const dir of dirs){
  const fpath=path.join(root,dir);
  try{
    const files=fs.readdirSync(fpath);
    for(const file of files){
      if(!file.endsWith('.ts'))continue;
      const fp=path.join(fpath,file);
      
      // Skip non-step files
      if(!/_steps|when|then|given|steps|shared|reorg|pubsub|backfill|pioneer|duel-matching|duel-/.test(file)){
        // Check if it's actually a step definition file
        const content=fs.readFileSync(fp,'utf8');
        if(!/Given\(|When\(|Then\(/.test(content)){
          continue;
        }
      }
      
      if(file==='types.ts') continue;
      
      const content=fs.readFileSync(fp,'utf8');
      const lines=content.split('\n');
      
      // Count Given/When/Then function definitions
      const g=content.split('\n').filter(l=>l.trim().startsWith('Given(')).length;
      const w=content.split('\n').filter(l=>l.trim().startsWith('When(')).length;
      const t=content.split('\n').filter(l=>l.trim().startsWith('Then(')).length;
      
      // Check for production code usage
      const prodMap={};
      if(/vault\./.test(content)) prodMap.vault=true;
      if(/matchmaking\./.test(content)) prodMap.mm=true;
      if(/worker\.vault/.test(content)) prodMap.vault=true;
      if(/worker\.matchmaking/.test(content)) prodMap.mm=true;
      if(/CircuitBreaker|cb\.(execute|currentState)/.test(content)) prodMap.cb=true;
      if(/DuelReaper|reaper\.(start|stop|tick)/.test(content)) prodMap.reaper=true;
      if(/OperatorBalanceMonitor|balanceMonitor\.(check|start|stop)/.test(content)) prodMap.bm=true;
      if(/withRetry|isTransientError/.test(content)) prodMap.retry=true;
      if(/HealthServer|healthServer/.test(content)) prodMap.health=true;
      if(/sessionManager\.(register|closeAll|logout|extendTTL|get|remove)/.test(content)) prodMap.sm=true;
      if(/bddAuthHelper|NonceManager|verifier\./.test(content)) prodMap.siwe=true;
      if(/duelCreator|createDuel\(/.test(content)) prodMap.saga=true;
      if(/pongGame|PongGameManager|this\.state\.worker\.pong/.test(content)) prodMap.pong=true;
      if(/chessGame|ChessGame|antiCheat|ChessEngine/.test(content)) prodMap.chess=true;
      if(/TypedEventBus|removeAllListeners|bus\./.test(content)) prodMap.events=true;
      if(/createBDDPlayer|createFakeSocket|bootBDDWorker|bdd-helpers/.test(content)) prodMap.helpers=true;
      if(/worker\.sessionManager/.test(content)) prodMap.sm=true;
      if(/worker\.deliveryManager/.test(content)) prodMap.dm=true;
      if(/TestableVault|vault\.seed|vault\.getBalance|vault\.deposit|vault\.withdraw/.test(content)) prodMap.vault=true;
      
      // Check for VOID/STATE-ONLY patterns
      let stateOnlySteps=0;
      let voidSteps=0;
      const contentLines=content.split('\n');
      let inStep=false;
      let stepHasProduction=false;
      let stepType='';
      
      for(let i=0;i<contentLines.length;i++){
        const line=contentLines[i];
        if(line.trim().match(/^(Given|When|Then)\(/)){
          // Close previous step
          if(inStep&&stepType){
            if(!stepHasProduction){
              if(isVoid(content, i)){
                voidSteps++;
              } else {
                stateOnlySteps++;
              }
            }
          }
          inStep=true;
          stepHasProduction=false;
          stepType=line.trim().substring(0,4);
        }
        if(inStep){
          // Check if step ended (closing paren + semicolon/line end)
          if(line.trim().match(/;\s*$/)&&line.trim().match(/\)\s*$/)){
            // Close step
            if(stepType){
              if(!stepHasProduction){
                if(isVoid(content, i-5)){
                  voidSteps++;
                } else {
                  stateOnlySteps++;
                }
              }
            }
            inStep=false;
          }
          // Check for production calls within step
          if(/vault\./i.test(line)||/matchmaking\./itest(line)||/\.execute\(/.test(line)||/worker\./i.test(line)){
            stepHasProduction=true;
          }
        }
      }
      
      const hasProd=Object.keys(prodMap).length>0;
      console.log(dir+'/'+file+'|'+lines.length+'L|G:'+g+'W:'+w+'T:'+t+'|prod:'+hasProd+'|keys:'+Object.keys(prodMap).join(',')+'|so:'+stateOnlySteps+'|void:'+voidSteps);
    }
  }catch(e){
    console.log(dir+':ERR',e.message);
  }
}

function isVoid(content, offset){
  const window=content.substr(Math.max(0,offset-200),200);
  return /\{\s*\}|\{\s*\/\*/.test(window);
}