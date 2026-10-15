import { describe, expect, it } from 'vitest';
import { moveLayer, orderedElements, proportionalSize } from './elements';
import { readSlideLayout, readSelection, type SlideLayout } from './layout';
import { readDeck, colorOpacity, withColorOpacity } from './slide-model';

const layout: SlideLayout = { media: {x:0,y:0}, texts: [],
  mediaFrames: [{id:'photo',assetId:'asset',x:0,y:0,width:200,height:100,fit:'fit',zoom:100,clipStart:0}],
  vectors: [{id:'shape',kind:'shape',shape:'rectangle',color:'#ffffff',x:0,y:0,width:100,height:100}],
};
describe('editor additions', () => {
  it('moves across element types and retains order and opacity after saving', () => {
    const next = moveLayer(layout, {element:'media',id:'photo'}, 1);
    const saved = readSlideLayout({a:{...next, opacity:{'media:photo':0.35}}}, 'a');
    expect(orderedElements(saved).map(ref=>ref.id)).toEqual(['shape','photo']);
    expect(saved.opacity?.['media:photo']).toBe(0.35);
    expect(moveLayer(saved,{element:'media',id:'photo'},1)).toBe(saved);
    expect(orderedElements({...saved,mediaFrames:[]})).toEqual([{element:'vector',id:'shape'}]);
  });
  it('keeps media proportions for either drag direction and minimum dimensions', () => {
    const rect = {x:0,y:0,width:200,height:100};
    expect(proportionalSize(rect, 100, 10)).toEqual({width:300,height:150});
    expect(proportionalSize(rect, 10, 100)).toEqual({width:400,height:200});
    expect(proportionalSize(rect, -1000, -1000)).toEqual({width:32,height:16});
  });
  it('retains whole-slide selection and custom dimensions format', () => {
    expect(readSelection({element:'slide',slideId:'a',slideIds:['a','b',7]})).toEqual({element:'slide',slideId:'a',slideIds:['a','b']});
    const deck = readDeck({});
    expect(readDeck({'slides.deck':{...deck,format:'custom'}}).format).toBe('custom');
    expect(deck.slides[0]!.shade).toBe(0);
  });
  it('roundtrips background transparency', () => {
    expect(withColorOpacity('#123456',50)).toBe('#12345680');
    expect(colorOpacity('#12345680')).toBe(50);
    expect(withColorOpacity('#12345600',100)).toBe('#123456');
  });
});
