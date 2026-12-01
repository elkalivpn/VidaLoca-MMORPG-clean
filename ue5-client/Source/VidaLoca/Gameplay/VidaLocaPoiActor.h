#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "Network/VidaLocaTypes.h"
#include "VidaLocaPoiActor.generated.h"

class USphereComponent;
class UBillboardComponent;
class AVidaLocaCharacter;

UCLASS()
class VIDALOCA_API AVidaLocaPoiActor : public AActor
{
	GENERATED_BODY()

public:
	AVidaLocaPoiActor();

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "VidaLoca|POI")
	TObjectPtr<USphereComponent> InteractionSphere;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|POI")
	FString PoiId = TEXT("movidas");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|POI")
	FString DisplayLabel = TEXT("Callejon de Movidas");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|POI")
	FString BackendActionId = TEXT("movidas");

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "VidaLoca|POI")
	float InteractionRadiusCm = 500.0f;

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|POI")
	void ConfigureFromManifest(const FVidaLocaDistrictPoi& PoiData);

	UFUNCTION(BlueprintCallable, Category = "VidaLoca|POI")
	bool TriggerPoiInteraction(AVidaLocaCharacter* Interactor);

protected:
	virtual void BeginPlay() override;

private:
	UFUNCTION()
	void HandleOverlapBegin(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex,
		bool bFromSweep,
		const FHitResult& SweepResult);

	UFUNCTION()
	void HandleOverlapEnd(
		UPrimitiveComponent* OverlappedComp,
		AActor* OtherActor,
		UPrimitiveComponent* OtherComp,
		int32 OtherBodyIndex);
};
