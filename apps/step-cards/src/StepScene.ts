import {
  appContext, Button, clipboard, Column, Dimension, IMUEvent, InputEvent, Row,
  sensors, speechRecognition, state, storage, Text, UIScene, type UI,
} from 'rapp'
import { HeadInput } from './headInput'
import { previewEdit, type EditPreview } from './voiceEdits'
import { Training, readProfile } from './handCalibration'
import { appendManuals, currentFlow, freshBook, parseManuals, restoreBook, rulesFor, shelf, spokenManual,
  type Flow, type Notebook } from './flows'

const KEY='step-cards:v1', CALIBRATION='step-cards:head-profile'
const WIDTH=Dimension.percent(1)
type Page='card'|'library'|'preview'|'rules'|'training'|'dictate'|'edit'

export class StepScene extends UIScene {
  private book=freshBook()
  private ready=false
  private busy=false
  private visible=false
  private closed=false
  private cursor=0
  private ruleIndex=0
  private preview:Flow[]=[]
  private edit?: EditPreview
  private readonly page=state<Page>('card')
  private readonly heading=state('步骤卡')
  private readonly body=state('正在读取进度…')
  private readonly hint=state('')
  private readonly advanceLabel=state('下一步')
  private readonly rulesLabel=state('要求')
  private readonly hasRules=state(false)
  private voiceId=''
  private voiceEpoch=0
  private voiceTimer?:ReturnType<typeof setTimeout>
  private listening=false
  private trainingTimer?:ReturnType<typeof setTimeout>
  private readonly head=new HeadInput(()=>this.render(),delta=>this.gesture(delta))

  protected override onCreate():void {
    super.onCreate()
    this.visible=appContext.isSceneVisible('glasses')
    const off=appContext.onSceneVisibilityChanged(change=>{
      if(change.target!=='glasses'||this.visible===change.visible)return
      this.visible=change.visible
      if(!this.visible)this.suspend()
      else if(this.ready){this.render();void this.head.start()}
    })
    const stopped=sensors.imu.onStopped(event=>this.head.stopped(event))
    this.container.registerSceneCleanup(()=>{this.closed=true;off();stopped();this.suspend()})
    void this.open()
  }
  private suspend():void {
    this.cancelVoice()
    clearTimeout(this.trainingTimer)
    if(this.page.get()==='training')this.page.set('library')
    if(this.page.get()==='dictate'||this.page.get()==='edit'){
      this.edit=undefined
      this.page.set('card')
    }
    this.head.stop()
  }
  private async open():Promise<void> {
    try {
      const raw=await storage.get(KEY)
      if(this.closed)return
      this.book=restoreBook(raw)
      const profile=await storage.get(CALIBRATION).catch(()=>null)
      if(this.closed)return
      this.head.setProfile(readProfile(profile))
      this.ready=true;this.render()
      if(this.visible)void this.head.start()
    }catch{if(!this.closed)this.body.set('进度读取失败，请重新打开步骤卡。')}
  }
  private render():void {
    if(!this.ready || this.closed)return
    const flow=currentFlow(this.book),index=this.book.positions[this.book.active]
    const rules=rulesFor(flow,index), done=index===flow.steps.length
    const page=this.page.get()
    if(page==='training')return
    if(page==='dictate'){
      this.heading.set(flow.title+'　语音编辑')
      this.body.set('说「在这一步后加一步，记录读数」或「撤回刚才的修改」')
      this.hint.set(this.listening?'正在听修改内容…':'点头重说　摇头取消')
    }else if(page==='edit' && this.edit){
      this.heading.set(this.edit.title)
      this.body.set(this.edit.text)
      this.hint.set(this.edit.action+'　·　点头保存，摇头取消')
    }else if(page==='library'){
      const all=shelf(this.book)
      this.heading.set(this.listening?'语音选册':'手册书架　'+(this.cursor<0?'语音':(this.cursor+1)+' / '+all.length))
      this.body.set(this.listening?'请说「打开」和手册名，或说「语音编辑」。':this.cursor<0?'语音选册':all[this.cursor].flow.title)
      this.hint.set(this.listening?'正在听书名…':'点头打开　摇头浏览下一本')
    }else if(page==='preview'){
      const first=this.preview[0]
      this.heading.set(this.preview.length===1?'导入 · '+first.title+' · '+first.steps.length+' 步':'待导入 '+this.preview.length+' 本手册')
      this.body.set(this.preview.length===1?first.steps[0]:this.preview.map(f=>f.title).join('、'))
      this.hint.set('点头确认导入　摇头取消')
    }else if(page==='rules'){
      this.heading.set(flow.title+'　要求 '+(this.ruleIndex+1)+' / '+rules.length)
      this.body.set(rules[this.ruleIndex]);this.hint.set('点头查看下一条　摇头回看')
    }else{
      this.heading.set(flow.title+'　'+(done?'已完成':(index+1)+' / '+flow.steps.length))
      this.body.set(done?'整套流程已完成。':flow.steps[index])
      this.advanceLabel.set(done?'重新开始':index===flow.steps.length-1?'完成':'下一步')
      this.hasRules.set(rules.length>0)
      this.rulesLabel.set('要求 '+rules.length)
      this.hint.set(done?'摇头回看最后一步':rules.length?'要求 · '+rules[0]:this.head.hint)
    }
  }
  private show(page:Page):void {
    if(!this.ready||this.busy||this.closed)return
    this.cancelVoice()
    if(page!=='edit')this.edit=undefined
    clearTimeout(this.trainingTimer)
    this.head.training=undefined
    this.page.set(page);this.ruleIndex=0;this.head.resetGesture();this.render()
  }
  private openShelf(voiceFirst=false):void {
    this.cursor=voiceFirst?-1:shelf(this.book).findIndex(e=>e.id===this.book.active)
    this.show('library')
  }
  private browse(delta:number):void {
    const total=shelf(this.book).length+1
    this.cursor=(this.cursor+1+delta+total)%total-1
    this.cancelVoice();this.render()
  }
  private choose():void {
    if(this.cursor<0){void this.voice();return}
    void this.save({...this.book,active:shelf(this.book)[this.cursor].id})
  }
  private async save(next:Notebook):Promise<void> {
    if(this.busy||!this.ready||this.closed)return
    this.busy=true
    try{
      await storage.set(KEY,JSON.stringify(next))
      if(this.closed)return
      this.book=next;this.preview=[];this.edit=undefined;this.page.set('card');this.cancelVoice();this.render()
    }catch{if(!this.closed)this.hint.set('保存失败，进度保留在原处，请重试')}
    finally{this.busy=false}
  }
  private move(delta:number,restart=false):void {
    const id=this.book.active,here=this.book.positions[id],length=currentFlow(this.book).steps.length
    if(delta<0 && here===0){this.openShelf(true);return}
    const next=restart&&here===length?0:Math.max(0,Math.min(length,here+delta))
    if(next!==here)void this.save({...this.book,positions:{...this.book.positions,[id]:next}})
  }
  private rule(delta:number):void {
    const length=rulesFor(currentFlow(this.book),this.book.positions[this.book.active]).length
    this.ruleIndex+=delta
    if(this.ruleIndex<0 || this.ruleIndex>=length)this.show('card')
    else this.render()
  }
  private gesture(delta:1|-1):void {
    if(!this.ready||!this.visible||this.closed||this.busy||this.listening)return
    switch(this.page.get()){
      case 'card':this.move(delta);break
      case 'library':if(delta===1)this.choose();else this.browse(1);break
      case 'preview':if(delta===1)this.usePreview();else this.show('library');break
      case 'rules':this.rule(delta);break
      case 'dictate':if(delta===1)void this.voice(true);else this.show('card');break
      case 'edit':if(delta===1)this.confirmEdit();else this.show('card');break
    }
  }
  private async importText():Promise<void> {
    if(this.busy||this.closed)return
    this.cancelVoice();this.busy=true
    try{
      const text=await clipboard.read()
      if(this.closed||!this.visible)return
      if(!text?.trim()){this.hint.set('请先在手机复制手册，每行一步');return}
      const flows=parseManuals(text)
      appendManuals(this.book,flows)
      this.preview=flows;this.page.set('preview');this.render()
    }catch(err){if(!this.closed)this.hint.set(err instanceof Error?err.message:'无法读取剪贴板')}
    finally{this.busy=false}
  }
  private usePreview():void {
    if(this.preview.length)void this.save(appendManuals(this.book,this.preview))
  }
  private cancelVoice():void {
    ++this.voiceEpoch;clearTimeout(this.voiceTimer)
    if(this.voiceId)void speechRecognition.cancel(this.voiceId).catch(()=>{})
    this.voiceId='';this.listening=false
  }
  private confirmEdit():void {
    if(this.visible && this.page.get()==='edit' && this.edit)void this.save(this.edit.next)
  }
  private async voice(editing=false):Promise<void> {
    if(this.listening||this.busy||!this.ready||!this.visible)return
    if(editing)this.show('dictate')
    else this.openShelf()
    const epoch=this.voiceEpoch
    this.listening=true;this.render()
    try{
      const caps=await speechRecognition.capabilities()
      if(epoch!==this.voiceEpoch)return
      if(!caps.available)throw Error('无法使用语音，请检查手机应用的麦克风权限')
      const {sessionId}=await speechRecognition.start({source:'default',language:'zh-CN'})
      if(epoch!==this.voiceEpoch){await speechRecognition.cancel(sessionId);return}
      this.voiceId=sessionId
      const duration=editing?8000:5000
      this.voiceTimer=setTimeout(()=>{void this.finishVoice(epoch,sessionId)},Math.min(duration,caps.maxDurationMs||duration))
    }catch{if(epoch===this.voiceEpoch){this.cancelVoice();this.render();this.hint.set('语音未启动，请检查手机应用的麦克风权限')}}
  }
  private async finishVoice(epoch:number,id:string):Promise<void> {
    try{
      const result=await speechRecognition.finish(id)
      if(epoch!==this.voiceEpoch)return
      this.voiceId='';this.listening=false
      const text=(result.text??'').trim()
      if(this.page.get()==='dictate'){
        if(/^(取消|返回)[。！]?$/.test(text)){this.show('card');return}
        this.edit=previewEdit(this.book,text)
        this.show('edit')
        return
      }
      if(/^(语音编辑|编辑步骤|修改步骤)[。！]?$/.test(text)){void this.voice(true);return}
      const active=spokenManual(this.book,text)
      await this.save({...this.book,active})
    }catch(err){if(epoch===this.voiceEpoch){this.cancelVoice();this.render();this.hint.set(err instanceof Error?err.message:'没有识别到手册名')}}
  }
  private train():void {
    this.show('training')
    const capture=new Training()
    this.head.training=capture
    const prompts=['请面向前方，保持静止','请自然点头，再回正','请左右摇头，再回正']
    const next=(stage:number)=>{
      if(this.closed||!this.visible||this.page.get()!=='training')return
      capture.stage=stage
      if(stage<3){
        this.heading.set('手势校准　'+(stage+1)+' / 3');this.body.set(prompts[stage]);this.hint.set('完成后自动进入下一项')
        this.trainingTimer=setTimeout(()=>next(stage+1),stage===0?1800:3200)
      }else{
        this.head.training=undefined
        try{
          const profile=capture.profile()
          this.head.setProfile(profile);this.show('card')
          void storage.set(CALIBRATION,JSON.stringify(profile)).catch(()=>{if(!this.closed)this.hint.set('本次校准有效，设置未能保存')})
        }catch(err){this.openShelf();this.hint.set(err instanceof Error?err.message:'请再校准一次')}
      }
    }
    next(0)
  }
  protected override onInputEvent(e:InputEvent):void {
    super.onInputEvent(e)
    if(e instanceof IMUEvent && this.visible && !this.closed && this.ready)this.head.sample(e)
  }
  protected override buildContent():UI {
    return Column({justify:'center',align:'center'},[
      Text({str:this.heading,maxLines:1}).style({height:24,fontSize:16,textColor:0xa0d9b8}),
      Text({str:this.body,maxLines:3,gravity:'center'}).style({width:WIDTH,height:66,fontSize:21,textColor:0xf3fff6}),
      Text({str:this.hint,maxLines:2,gravity:'center'}).style({width:WIDTH,height:38,fontSize:14,textColor:0xa5bcad}),
      this.page.get()==='card' ? Row({justify:'center'},[
        Button({label:'上一步'}).onClick(()=>this.move(-1)),
        Button({label:this.advanceLabel}).onClick(()=>this.move(1,true)),
        this.hasRules.get()?Button({label:this.rulesLabel}).onClick(()=>this.show('rules')):Text({str:''}),
        Button({label:'选流程'}).onClick(()=>this.openShelf()),
        Button({label:'语音选册'}).onClick(()=>{void this.voice()}),
        Button({label:'语音编辑'}).onClick(()=>{void this.voice(true)}),
      ]) : this.page.get()==='library' ? Column({align:'center'},[
        Row({justify:'center'},[
          Button({label:'上一本'}).onClick(()=>this.browse(-1)),Button({label:'打开'}).onClick(()=>this.choose()),
          Button({label:'下一本'}).onClick(()=>this.browse(1)),Button({label:'语音选册'}).onClick(()=>{void this.voice()}),
        ]),
        Row({justify:'center'},[
          Button({label:'导入文本'}).onClick(()=>{void this.importText()}),Button({label:'手势校准'}).onClick(()=>this.train()),
          Button({label:'返回'}).onClick(()=>this.show('card')),
        ]),
      ]) : this.page.get()==='edit' ? Row({justify:'center'},[
        Button({label:'保存修改'}).onClick(()=>this.confirmEdit()),
        Button({label:'重说'}).onClick(()=>{void this.voice(true)}),
        Button({label:'取消'}).onClick(()=>this.show('card')),
      ]) : this.page.get()==='dictate' ? Row({justify:'center'},[
        Button({label:'重说'}).onClick(()=>{this.cancelVoice();void this.voice(true)}),
        Button({label:'取消'}).onClick(()=>this.show('card')),
      ]) : this.page.get()==='preview' ? Row({justify:'center'},[
        Button({label:'使用此流程'}).onClick(()=>this.usePreview()),Button({label:'取消'}).onClick(()=>this.show('library')),
      ]) : this.page.get()==='rules' ? Row({justify:'center'},[
        Button({label:'上一条'}).onClick(()=>this.rule(-1)),Button({label:'下一条'}).onClick(()=>this.rule(1)),
        Button({label:'返回步骤'}).onClick(()=>this.show('card')),
      ]) : Button({label:'取消校准'}).onClick(()=>this.openShelf()),
    ]).style({width:WIDTH,height:Dimension.percent(1),background:0x000000})
  }
}
