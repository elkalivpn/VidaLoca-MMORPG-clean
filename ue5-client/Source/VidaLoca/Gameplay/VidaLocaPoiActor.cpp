#include "VidaLocaPoiActor.h"
#include "VidaLoca.h"
#include "Components/SphereComponent.h"
#include "Engine/GameInstance.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "Network/VidaLocaApiSubsystem.h"

AVidaLocaPoiActor::AVidaLocaPoiActor()
{
	PrimaryActorTick.bCanEverTick = false;

	InteractionSphere = CreateDefaultSubobject<USphereComponent>(TEXT("InteractionSphere"));
	SetRootComponent(InteractionSphere);
	InteractionSphere->InitSphereRadius(InteractionRadiusCm);
	InteractionSphere->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
	InteractionSphere->SetCollisionResponseToAllChannels(ECR_Ignore);
	InteractionSphere->SetCollisionResponseToChannel(ECC_Pawn, ECR_Overlap);
	InteractionSphere->SetGenerateOverlapEvents(true);
}

void AVidaLocaPoiActor::BeginPlay()
{
	Super::BeginPlay();

	InteractionSphere->SetSphereRadius(InteractionRadiusCm);
	InteractionSphere->OnComponentBeginOverlap.AddDynamic(this, &AVidaLocaPoiActor::HandleOverlapBegin);
	InteractionSphere->OnComponentEndOverlap.AddDynamic(this, &AVidaLocaPoiActor::HandleOverlapEnd);
}

void AVidaLocaPoiActor::ConfigureFromManifest(const FVidaLocaDistrictPoi& PoiData)
{
	PoiId = PoiData.PoiId;
	DisplayLabel = PoiData.Label;
	BackendActionId = PoiData.ActionId;
	InteractionRadiusCm = FMath::Max(250.0f, PoiData.RadiusCm);
	if (InteractionSphere)
	{
		InteractionSphere->SetSphereRadius(InteractionRadiusCm);
	}
	SetActorLocation(PoiData.WorldLocationCm);
}

bool AVidaLocaPoiActor::TriggerPoiInteraction(AVidaLocaCharacter* Interactor)
{
	if (!Interactor || BackendActionId.IsEmpty())
	{
		return false;
	}

	if (UGameInstance* GI = GetGameInstance())
	{
		if (UVidaLocaApiSubsystem* Api = GI->GetSubsystem<UVidaLocaApiSubsystem>())
		{
			if (Api->GetAccessToken().IsEmpty())
			{
				UE_LOG(LogVidaLoca, Warning, TEXT("POI [%s] requires authenticated session"), *PoiId);
				return false;
			}
			Api->ExecuteStreetAction(BackendActionId);
			return true;
		}
	}
	return false;
}

void AVidaLocaPoiActor::HandleOverlapBegin(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32,
	bool,
	const FHitResult&)
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled())
		{
			Char->SetNearbyPoi(this);
		}
	}
}

void AVidaLocaPoiActor::HandleOverlapEnd(
	UPrimitiveComponent*,
	AActor* OtherActor,
	UPrimitiveComponent*,
	int32)
{
	if (AVidaLocaCharacter* Char = Cast<AVidaLocaCharacter>(OtherActor))
	{
		if (Char->IsLocallyControlled() && Char->GetNearbyPoi() == this)
		{
			Char->SetNearbyPoi(nullptr);
		}
	}
}
